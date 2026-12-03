import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { assets } from "@/lib/db/schema";
import { requireApiUser } from "@/lib/auth/session";
import { toErrorResponse, ApiError } from "@/lib/api";
import { deleteObject, signMediaUrl } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(_: Request, ctx: Ctx) {
  try {
    const { user } = await requireApiUser();
    const { id } = await ctx.params;
    const [asset] = await db.select().from(assets).where(and(eq(assets.id, id), eq(assets.userId, user.id))).limit(1);
    if (!asset) throw new ApiError(404, "Asset not found.");
    await deleteObject(asset.storageKey).catch(() => undefined);
    await db.delete(assets).where(eq(assets.id, id));
    return NextResponse.json({ ok: true });
  } catch (error) { return toErrorResponse(error); }
}

export async function GET(_: Request, ctx: Ctx) {
  try {
    const { user } = await requireApiUser();
    const { id } = await ctx.params;
    const [asset] = await db.select().from(assets).where(and(eq(assets.id, id), eq(assets.userId, user.id))).limit(1);
    if (!asset) throw new ApiError(404, "Asset not found.");
    return NextResponse.json({ asset: { ...asset, url: signMediaUrl(asset.storageKey) } });
  } catch (error) { return toErrorResponse(error); }
}
