import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { toErrorResponse } from "@/lib/api";
import { db } from "@/lib/db";
import { subscriptions, plans } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export async function GET() {
  try {
    const session = await getSessionUser();
    if (!session) return NextResponse.json({ user: null });
    const { user } = session;
    const [sub] = await db
      .select({ creditsBalance: subscriptions.creditsBalance, planId: subscriptions.planId, planName: plans.name })
      .from(subscriptions)
      .leftJoin(plans, eq(subscriptions.planId, plans.id))
      .where(eq(subscriptions.userId, user.id))
      .limit(1);
    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        avatarUrl: user.avatarUrl,
        emailVerifiedAt: user.emailVerifiedAt,
        createdAt: user.createdAt,
        credits: sub?.creditsBalance ?? 0,
        planId: sub?.planId ?? "free",
        planName: sub?.planName ?? "Free",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
