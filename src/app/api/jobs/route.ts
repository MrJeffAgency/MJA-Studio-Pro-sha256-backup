import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { generationJobs } from "@/lib/db/schema";
import { requireApiUser } from "@/lib/auth/session";
import { toErrorResponse, ApiError } from "@/lib/api";
import { serializeAsset } from "@/lib/assets";
import { assets } from "@/lib/db/schema";

export async function GET(request: Request) {
  try {
    const { user } = await requireApiUser();
    const url = new URL(request.url);
    const limit = Math.min(Number(url.searchParams.get("limit") ?? 30), 100);
    const rows = await db.select().from(generationJobs).where(eq(generationJobs.userId, user.id)).orderBy(desc(generationJobs.createdAt)).limit(limit);
    return NextResponse.json({ jobs: rows });
  } catch (error) { return toErrorResponse(error); }
}
