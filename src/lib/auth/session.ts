import { cookies } from "next/headers";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { sessions, users, type User } from "@/lib/db/schema";
import { randomToken, sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/api";
import { env } from "@/lib/env";

export const SESSION_COOKIE = "mja_session";
const SESSION_TTL_DAYS = 30;

export function sessionCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export async function createSession(
  userId: string,
  meta: { ip?: string; userAgent?: string } = {},
): Promise<string> {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({
    userId,
    tokenHash: sha256(token),
    expiresAt,
    ip: meta.ip,
    userAgent: meta.userAgent?.slice(0, 400),
  });
  const store = await cookies();
  store.set(SESSION_COOKIE, token, sessionCookieOptions(SESSION_TTL_DAYS * 86400));
  return token;
}

export async function destroyCurrentSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
  }
  store.delete(SESSION_COOKIE);
}

export interface SessionUser {
  user: User;
  sessionId: string;
}

/** Resolve the current user. Cached per request. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const rows = await db
    .select({ user: users, sessionId: sessions.id, expiresAt: sessions.expiresAt })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.tokenHash, sha256(token)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  if (row.expiresAt.getTime() < Date.now()) {
    await db.delete(sessions).where(eq(sessions.id, row.sessionId));
    return null;
  }
  return { user: row.user, sessionId: row.sessionId };
});

export async function requireApiUser(): Promise<SessionUser> {
  const session = await getSessionUser();
  if (!session) {
    throw new ApiError(401, "You must be signed in to do that.", "unauthenticated");
  }
  return session;
}

export async function requireApiAdmin(): Promise<SessionUser> {
  const session = await requireApiUser();
  if (session.user.role !== "admin") {
    throw new ApiError(403, "Administrator access required.", "forbidden");
  }
  return session;
}

export async function requireVerifiedUser(): Promise<SessionUser> {
  const session = await requireApiUser();
  if (env.email.requireVerification && !session.user.emailVerifiedAt) {
    throw new ApiError(
      403,
      "Please verify your email address before using the studios.",
      "email_unverified",
    );
  }
  return session;
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim().slice(0, 100);
  return request.headers.get("x-real-ip")?.slice(0, 100) ?? "unknown";
}
