import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { env } from "@/lib/env";
import { randomToken } from "@/lib/crypto";
import { getSessionUser } from "@/lib/auth/session";
import {
  encodeOAuthState,
  loginAuthorizeUrl,
  loginProviderConfigured,
  type OAuthLoginProvider,
} from "@/lib/auth/oauth";

type Ctx = { params: Promise<{ provider: string }> };

function isProvider(value: string): value is OAuthLoginProvider {
  return value === "google" || value === "github";
}

function redirectTo(path: string, params?: Record<string, string>): NextResponse {
  const url = new URL(path, env.appUrl);
  for (const [key, value] of Object.entries(params ?? {})) {
    url.searchParams.set(key, value);
  }
  return NextResponse.redirect(url);
}

export async function GET(request: Request, ctx: Ctx) {
  const { provider } = await ctx.params;
  if (!isProvider(provider)) {
    return redirectTo("/login", { error: "Unsupported sign-in provider." });
  }
  if (!loginProviderConfigured(provider)) {
    return redirectTo("/login", {
      error: `${provider === "github" ? "GitHub" : "Google"} sign-in is not configured yet. Ask the site owner to set the OAuth client ID and secret.`,
    });
  }

  const url = new URL(request.url);
  const intent = url.searchParams.get("intent") === "connect" ? "connect" : "login";
  const next = url.searchParams.get("next") || "/dashboard";
  let userId: string | undefined;

  if (intent === "connect") {
    const session = await getSessionUser();
    if (!session) return redirectTo("/login", { next: "/settings" });
    userId = session.user.id;
  }

  const state = randomToken(24);
  const payload = encodeOAuthState({ state, provider, intent, next, userId });
  const store = await cookies();
  store.set("mja_oauth_state", payload, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.isProduction,
    path: "/",
    maxAge: 600,
  });

  return NextResponse.redirect(loginAuthorizeUrl(provider, state));
}
