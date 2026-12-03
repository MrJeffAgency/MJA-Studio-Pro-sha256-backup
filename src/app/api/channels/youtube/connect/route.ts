import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/session";
import { toErrorResponse, ApiError } from "@/lib/api";
import { youtubeConfigured, youtubeAuthorizeUrl } from "@/lib/youtube";
import { randomToken, sha256 } from "@/lib/crypto";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

export async function GET() {
  try {
    await requireApiUser();
    if (!youtubeConfigured()) throw new ApiError(503, "YouTube OAuth is not configured. Set YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET.");
    const state = randomToken(24);
    const store = await cookies();
    store.set("yt_oauth_state", sha256(state), { httpOnly: true, sameSite: "lax", secure: env.isProduction, path: "/", maxAge: 600 });
    return NextResponse.redirect(youtubeAuthorizeUrl(state));
  } catch (error) { return toErrorResponse(error); }
}
