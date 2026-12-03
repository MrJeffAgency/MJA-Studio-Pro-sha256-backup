import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { resolveObjectPath, isValidKey, verifyMediaSignature } from "@/lib/storage";

export const runtime = "nodejs";

function contentTypeFor(key: string): string {
  const ext = path.extname(key).toLowerCase();
  const map: Record<string, string> = {
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
    ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".m4a": "audio/mp4", ".aac": "audio/aac",
    ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".json": "application/json", ".txt": "text/plain",
  };
  return map[ext] ?? "application/octet-stream";
}

type Ctx = { params: Promise<{ key: string[] }> };

export async function GET(request: Request, ctx: Ctx) {
  const { key: parts } = await ctx.params;
  const key = parts.join("/");
  const url = new URL(request.url);
  const exp = url.searchParams.get("exp") ?? "";
  const sig = url.searchParams.get("sig") ?? "";
  if (!isValidKey(key) || !verifyMediaSignature(key, exp, sig)) {
    return NextResponse.json({ error: "Invalid or expired media URL." }, { status: 403 });
  }
  try {
    const full = resolveObjectPath(key);
    const data = await fs.readFile(full);
    return new NextResponse(data, {
      headers: {
        "Content-Type": contentTypeFor(key),
        "Content-Length": String(data.byteLength),
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}
