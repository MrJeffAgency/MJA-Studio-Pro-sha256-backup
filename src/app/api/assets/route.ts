import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { assets } from "@/lib/db/schema";
import { requireApiUser } from "@/lib/auth/session";
import { toErrorResponse, ApiError } from "@/lib/api";
import { persistAsset } from "@/lib/assets";
import { ALLOWED_UPLOAD_MIME, signMediaUrl } from "@/lib/storage";
import { env } from "@/lib/env";

export async function GET(request: Request) {
  try {
    const { user } = await requireApiUser();
    const url = new URL(request.url);
    const projectId = url.searchParams.get("projectId");
    const kind = url.searchParams.get("kind");
    const conditions = [eq(assets.userId, user.id)];
    if (projectId) conditions.push(eq(assets.projectId, projectId));
    if (kind) conditions.push(eq(assets.kind, kind));
    const rows = await db.select().from(assets).where(and(...conditions)).orderBy(desc(assets.createdAt)).limit(100);
    return NextResponse.json({
      assets: rows.map((a) => ({ ...a, url: signMediaUrl(a.storageKey) })),
    });
  } catch (error) { return toErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireApiUser();
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "A file is required.");
    if (file.size > env.maxUploadMb * 1024 * 1024) throw new ApiError(413, `File exceeds ${env.maxUploadMb}MB limit.`);
    if (!ALLOWED_UPLOAD_MIME.has(file.type)) throw new ApiError(415, `File type ${file.type || "unknown"} is not allowed.`);
    const projectId = String(form.get("projectId") || "") || null;
    const data = Buffer.from(await file.arrayBuffer());
    const asset = await persistAsset({
      userId: user.id, projectId, name: file.name || "upload", mimeType: file.type, data, source: "upload",
      metadata: { originalName: file.name },
    });
    return NextResponse.json({ asset: { ...asset, url: signMediaUrl(asset.storageKey) } }, { status: 201 });
  } catch (error) { return toErrorResponse(error); }
}
