import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { automations } from "@/lib/db/schema";
import { requireApiUser } from "@/lib/auth/session";
import { parseJson, toErrorResponse, ApiError } from "@/lib/api";
import { z } from "zod";

type Ctx = { params: Promise<{ id: string }> };
const patchSchema = z.object({ status: z.enum(["active","paused"]).optional(), name: z.string().min(1).max(120).optional(), instructions: z.string().min(1).max(4000).optional() });

export async function PATCH(request: Request, ctx: Ctx) {
  try {
    const { user } = await requireApiUser();
    const { id } = await ctx.params;
    const input = await parseJson(request, patchSchema);
    const [row] = await db.update(automations).set({ ...input, updatedAt: new Date() }).where(and(eq(automations.id, id), eq(automations.userId, user.id))).returning();
    if (!row) throw new ApiError(404, "Automation not found.");
    return NextResponse.json({ automation: row });
  } catch (error) { return toErrorResponse(error); }
}

export async function DELETE(_: Request, ctx: Ctx) {
  try {
    const { user } = await requireApiUser();
    const { id } = await ctx.params;
    const [row] = await db.delete(automations).where(and(eq(automations.id, id), eq(automations.userId, user.id))).returning({ id: automations.id });
    if (!row) throw new ApiError(404, "Automation not found.");
    return NextResponse.json({ ok: true });
  } catch (error) { return toErrorResponse(error); }
}
