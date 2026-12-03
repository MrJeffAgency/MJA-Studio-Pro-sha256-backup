import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  auditLogs,
  authTokens,
  creditTransactions,
  oauthAccounts,
  plans,
  subscriptions,
  users,
  type User,
} from "@/lib/db/schema";
import { hashPassword, randomToken, sha256, verifyPassword } from "@/lib/crypto";
import { ApiError } from "@/lib/api";
import { env } from "@/lib/env";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function ensureDefaultPlan() {
  const existing = await db.select().from(plans).where(eq(plans.id, "free")).limit(1);
  if (existing[0]) return existing[0];

  const inserted = await db
    .insert(plans)
    .values({
      id: "free",
      name: "Free",
      description: "Explore the studio with a starter credit grant.",
      priceCents: 0,
      currency: "USD",
      monthlyCredits: 50,
      features: [
        "50 starter credits",
        "All creative studios",
        "1 automation",
        "720p exports",
      ],
      isActive: true,
      isDefault: true,
      sortOrder: 0,
    })
    .onConflictDoNothing()
    .returning();
  if (inserted[0]) return inserted[0];
  const again = await db.select().from(plans).where(eq(plans.id, "free")).limit(1);
  return again[0]!;
}

export async function createUser(input: {
  email: string;
  password: string;
  name: string;
}): Promise<User> {
  const email = normalizeEmail(input.email);
  if (!EMAIL_RE.test(email)) throw new ApiError(422, "Enter a valid email address.");
  if (input.password.length < 8 || input.password.length > 200) {
    throw new ApiError(422, "Password must be at least 8 characters.");
  }
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new ApiError(422, "Please enter your name.");

  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing[0]) throw new ApiError(409, "An account with that email already exists.");

  const plan = await ensureDefaultPlan();
  const role = env.adminEmails.includes(email) ? "admin" : "user";

  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({
        email,
        name,
        passwordHash: hashPassword(input.password),
        role,
        emailVerifiedAt: env.email.requireVerification ? null : new Date(),
      })
      .returning();
    if (!user) throw new ApiError(500, "Could not create account.");

    await tx.insert(subscriptions).values({
      userId: user.id,
      planId: plan.id,
      status: "active",
      creditsBalance: plan.monthlyCredits,
    });

    if (plan.monthlyCredits > 0) {
      await tx.insert(creditTransactions).values({
        userId: user.id,
        amount: plan.monthlyCredits,
        type: "grant",
        description: `Welcome credit grant (${plan.name} plan)`,
        balanceAfter: plan.monthlyCredits,
      });
    }
    return user;
  });
}

export async function authenticateUser(email: string, password: string): Promise<User> {
  const normalized = normalizeEmail(email);
  const [user] = await db.select().from(users).where(eq(users.email, normalized)).limit(1);
  // Always run a hash comparison to reduce timing differences.
  const valid = verifyPassword(password, user?.passwordHash ?? null);
  if (!user || !valid) {
    throw new ApiError(401, "Incorrect email or password.", "invalid_credentials");
  }
  return user;
}

export async function changePassword(userId: string, current: string, next: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new ApiError(404, "Account not found.");
  if (user.passwordHash && !verifyPassword(current, user.passwordHash)) {
    throw new ApiError(400, "Your current password is incorrect.", "invalid_password");
  }
  if (next.length < 8 || next.length > 200) {
    throw new ApiError(422, "New password must be at least 8 characters.");
  }
  await db
    .update(users)
    .set({ passwordHash: hashPassword(next), updatedAt: new Date() })
    .where(eq(users.id, userId));
}

/* ----------------------------- Auth tokens ------------------------------ */

export async function issueAuthToken(userId: string, type: "email_verify" | "password_reset") {
  const token = randomToken(32);
  const ttlMs = type === "password_reset" ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  await db.insert(authTokens).values({
    userId,
    type,
    tokenHash: sha256(token),
    expiresAt: new Date(Date.now() + ttlMs),
  });
  return token;
}

export async function consumeAuthToken(
  token: string,
  type: "email_verify" | "password_reset",
): Promise<string> {
  const hash = sha256(token);
  const [row] = await db
    .select()
    .from(authTokens)
    .where(and(eq(authTokens.tokenHash, hash), eq(authTokens.type, type)))
    .limit(1);
  if (!row) throw new ApiError(400, "This link is invalid or has expired.", "invalid_token");
  if (row.usedAt) throw new ApiError(400, "This link has already been used.", "used_token");
  if (row.expiresAt.getTime() < Date.now()) {
    throw new ApiError(400, "This link has expired. Request a new one.", "expired_token");
  }
  await db.update(authTokens).set({ usedAt: new Date() }).where(eq(authTokens.id, row.id));
  return row.userId;
}

/* ------------------------------- OAuth ---------------------------------- */

export async function findOrCreateOAuthUser(input: {
  provider: "google" | "github";
  providerAccountId: string;
  email: string;
  name: string;
  avatarUrl?: string;
}): Promise<User> {
  const existing = await db
    .select({ user: users })
    .from(oauthAccounts)
    .innerJoin(users, eq(oauthAccounts.userId, users.id))
    .where(
      and(
        eq(oauthAccounts.provider, input.provider),
        eq(oauthAccounts.providerAccountId, input.providerAccountId),
      ),
    )
    .limit(1);

  if (existing[0]) return existing[0].user;

  const email = normalizeEmail(input.email);
  if (!EMAIL_RE.test(email)) {
    throw new ApiError(400, "Your OAuth provider did not return a usable email address.");
  }

  const [byEmail] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  let user = byEmail;
  if (!user) {
    user = await createUser({
      email,
      name: input.name || email.split("@")[0]!,
      password: randomToken(24),
    });
    await db
      .update(users)
      .set({ emailVerifiedAt: new Date(), avatarUrl: input.avatarUrl })
      .where(eq(users.id, user.id));
  }

  await db
    .insert(oauthAccounts)
    .values({
      userId: user.id,
      provider: input.provider,
      providerAccountId: input.providerAccountId,
    })
    .onConflictDoNothing();

  return user;
}

/* -------------------------------- Misc ---------------------------------- */

export async function recordAudit(
  userId: string | null,
  action: string,
  detail?: Record<string, unknown>,
  ip?: string,
) {
  await db.insert(auditLogs).values({ userId, action, detail, ip });
}

export async function deleteUserAccount(userId: string): Promise<void> {
  // Cascades remove projects, assets, jobs, automations, channels, and related rows.
  await db.delete(users).where(eq(users.id, userId));
}

export async function countUsers(): Promise<number> {
  const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(users);
  return row?.count ?? 0;
}
