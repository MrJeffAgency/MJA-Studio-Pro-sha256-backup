import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { socialAccounts } from "@/lib/db/schema";
import { requireApiUser } from "@/lib/auth/session";
import { toErrorResponse, ApiError } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };
export async function DELETE(_: Request, ctx: Ctx) {
  try {
    const { user } = await requireApiUser();
    const { id } = await ctx.params;
    const [row] = await db.delete(socialAccounts).where(and(eq(socialAccounts.id, id), eq(socialAccounts.userId, user.id))).returning({ id: socialAccounts.id });
    if (!row) throw new ApiError(404, "Channel not found.");
    return NextResponse.json({ ok: true });
  } catch (error) { return toErrorResponse(error); }
}
