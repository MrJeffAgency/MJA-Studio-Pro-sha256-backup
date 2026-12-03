import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/auth/session";
import { sha256, safeEqual } from "@/lib/crypto";
import { exchangeYoutubeCode, fetchYoutubeChannel, storeYoutubeAccount } from "@/lib/youtube";
import { env } from "@/lib/env";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");
  const redirect = (ok: boolean, msg: string) => NextResponse.redirect(`${env.appUrl}/channels?youtube=${ok ? "ok" : "error"}&msg=${encodeURIComponent(msg)}`);

  if (error) return redirect(false, error);
  if (!code || !state) return redirect(false, "Missing OAuth callback parameters.");
  const session = await getSessionUser();
  if (!session) return redirect(false, "You must be signed in.");
  const store = await cookies();
  const expected = store.get("yt_oauth_state")?.value;
  store.delete("yt_oauth_state");
  if (!expected || !safeEqual(expected, sha256(state))) return redirect(false, "Invalid OAuth state.");

  try {
    const tokens = await exchangeYoutubeCode(code);
    const channel = await fetchYoutubeChannel(tokens.access_token!);
    await storeYoutubeAccount(session.user.id, tokens, channel);
    return redirect(true, `Connected ${channel.name}`);
  } catch (err) {
    return redirect(false, err instanceof Error ? err.message : "YouTube connection failed.");
  }
}
