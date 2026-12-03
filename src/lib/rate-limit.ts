import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { rateLimitBuckets } from "@/lib/db/schema";
import { ApiError } from "@/lib/api";

/**
 * Fixed-window rate limiter backed by PostgreSQL, so limits survive restarts
 * and are shared between the web app and worker processes.
 */
export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<{ remaining: number }> {
  const windowMs = windowSeconds * 1000;
  const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  const safeKey = key.slice(0, 200);

  const [row] = await db
    .insert(rateLimitBuckets)
    .values({ key: safeKey, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimitBuckets.key, rateLimitBuckets.windowStart],
      set: { count: sql`${rateLimitBuckets.count} + 1` },
    })
    .returning({ count: rateLimitBuckets.count });

  const count = row?.count ?? 1;
  if (count > limit) {
    throw new ApiError(
      429,
      "Too many requests. Please wait a moment and try again.",
      "rate_limited",
    );
  }
  return { remaining: Math.max(0, limit - count) };
}

export async function enforceRateLimit(
  request: Request,
  bucket: string,
  limit: number,
  windowSeconds: number,
  identifier?: string,
) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "local";
  return rateLimit(`${bucket}:${identifier ?? ip}`, limit, windowSeconds);
}

/** Called by the worker to prune old windows. */
export async function pruneRateLimits() {
  await db.execute(
    sql`delete from ${rateLimitBuckets} where window_start < now() - interval '1 day'`,
  );
}
