import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { creditTransactions, subscriptions } from "@/lib/db/schema";
import { ApiError } from "@/lib/api";

/**
 * Credit accounting. All mutations run inside a transaction with a row lock on
 * the user's subscription so concurrent jobs cannot overdraw the balance.
 */

async function mutateBalance(
  userId: string,
  amount: number,
  type: "grant" | "purchase" | "usage" | "refund" | "adjustment",
  description: string,
  opts: { jobId?: string; paymentId?: string } = {},
): Promise<number> {
  return db.transaction(async (tx) => {
    const [sub] = await tx
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, userId))
      .for("update")
      .limit(1);
    if (!sub) throw new ApiError(404, "No subscription found for this account.");

    const next = sub.creditsBalance + amount;
    if (next < 0) {
      throw new ApiError(
        402,
        `Not enough credits. This action needs ${Math.abs(amount)} credits and you have ${sub.creditsBalance}.`,
        "insufficient_credits",
        { required: Math.abs(amount), balance: sub.creditsBalance },
      );
    }

    await tx
      .update(subscriptions)
      .set({ creditsBalance: next, updatedAt: new Date() })
      .where(eq(subscriptions.id, sub.id));

    await tx.insert(creditTransactions).values({
      userId,
      amount,
      type,
      description,
      jobId: opts.jobId,
      paymentId: opts.paymentId,
      balanceAfter: next,
    });
    return next;
  });
}

export function consumeCredits(
  userId: string,
  amount: number,
  description: string,
  jobId?: string,
): Promise<number> {
  if (amount <= 0) return Promise.resolve(0);
  return mutateBalance(userId, -amount, "usage", description, { jobId });
}

export function grantCredits(
  userId: string,
  amount: number,
  type: "grant" | "purchase" | "refund" | "adjustment",
  description: string,
  opts?: { jobId?: string; paymentId?: string },
): Promise<number> {
  return mutateBalance(userId, Math.abs(amount), type, description, opts);
}

export function refundCredits(
  userId: string,
  amount: number,
  description: string,
  jobId?: string,
): Promise<number> {
  if (amount <= 0) return Promise.resolve(0);
  return mutateBalance(userId, Math.abs(amount), "refund", description, { jobId });
}

export async function getCreditBalance(userId: string): Promise<number> {
  const [row] = await db
    .select({ balance: subscriptions.creditsBalance })
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .limit(1);
  return row?.balance ?? 0;
}

/** Estimated credit prices per operation. Configurable via admin_settings. */
export const CREDIT_PRICES = {
  text: 1,
  image: 5,
  speech: 3,
  transcription: 4,
  music: 20,
  video: 80,
  render_edit: 8,
  render_animation: 10,
  export_clip: 3,
  analyze_media: 4,
} as const;

export function estimateCreditCost(kind: keyof typeof CREDIT_PRICES, count = 1): number {
  return CREDIT_PRICES[kind] * Math.max(1, count);
}

export async function creditSummary(userId: string) {
  const [sub] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .limit(1);
  const [usage] = await db
    .select({ spent: sql<number>`coalesce(sum(case when amount < 0 then -amount else 0 end), 0)::int` })
    .from(creditTransactions)
    .where(eq(creditTransactions.userId, userId));
  return { balance: sub?.creditsBalance ?? 0, planId: sub?.planId ?? "free", spent: usage?.spent ?? 0 };
}
