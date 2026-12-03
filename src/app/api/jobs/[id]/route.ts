import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { generationJobs, assets } from "@/lib/db/schema";
import { requireApiUser } from "@/lib/auth/session";
import { toErrorResponse, ApiError } from "@/lib/api";
import { signMediaUrl } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, ctx: Ctx) {
  try {
    const { user } = await requireApiUser();
    const { id } = await ctx.params;
    const [job] = await db.select().from(generationJobs).where(and(eq(generationJobs.id, id), eq(generationJobs.userId, user.id))).limit(1);
    if (!job) throw new ApiError(404, "Job not found.");
    let asset = null;
    if (job.resultAssetId) {
      const [a] = await db.select().from(assets).where(eq(assets.id, job.resultAssetId)).limit(1);
      if (a) asset = { ...a, url: signMediaUrl(a.storageKey) };
    }
    return NextResponse.json({ job, asset });
  } catch (error) { return toErrorResponse(error); }
}
