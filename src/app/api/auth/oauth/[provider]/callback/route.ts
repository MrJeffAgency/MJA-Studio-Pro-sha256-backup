import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/crypto";
import { ApiError } from "@/lib/api";
import { createSession, clientIp, getSessionUser } from "@/lib/auth/session";
import { findOrCreateOAuthUser, recordAudit } from "@/lib/auth/users";
import {
  decodeOAuthState,
  exchangeLoginCode,
  linkOAuthAccount,
  type OAuthLoginProvider,
} from "@/lib/auth/oauth";
import { ensureGithubMediaRepo } from "@/lib/storage/github";

type Ctx = { params: Promise<{ provider: string }> };

function isProvider(value: string): value is OAuthLoginProvider {
  return value === "google" || value === "github";
}

function safeNext(value: string | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/dashboard";
  return value;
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

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") ?? "";
  const providerError = url.searchParams.get("error");

  const store = await cookies();
  const rawState = store.get("mja_oauth_state")?.value;
  store.delete("mja_oauth_state");
  const saved = rawState ? decodeOAuthState(rawState) : null;

  const fail = (message: string) =>
    saved?.intent === "connect"
      ? redirectTo("/settings", { storage: "error", msg: message })
      : redirectTo("/login", { error: message });

  if (!saved || saved.provider !== provider || !safeEqual(saved.state, state)) {
    return fail("Sign-in session expired or was invalid. Please try again.");
  }
  if (providerError) return fail(`Sign-in was cancelled (${providerError}).`);
  if (!code) return fail("Sign-in did not return an authorization code.");

  try {
    const result = await exchangeLoginCode(provider, code);

    if (saved.intent === "connect") {
      const session = await getSessionUser();
      if (!session || session.user.id !== saved.userId) {
        return fail("Your MJA session expired. Sign in again and retry connecting the account.");
      }
      await linkOAuthAccount({
        userId: session.user.id,
        provider,
        providerAccountId: result.providerAccountId,
        accountLogin: result.accountLogin,
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        scope: result.scope,
      });
      await recordAudit(session.user.id, "auth.oauth.connect", { provider }, clientIp(request));
      if (provider === "github") {
        await ensureGithubMediaRepo(session.user.id).catch((err) => {
          console.warn("[oauth] could not create GitHub media repo:", err instanceof Error ? err.message : err);
        });
      }
      return redirectTo("/settings", { storage: "connected" });
    }

    const user = await findOrCreateOAuthUser({
      provider,
      providerAccountId: result.providerAccountId,
      email: result.email,
      name: result.name,
      avatarUrl: result.avatarUrl,
    });
    await linkOAuthAccount({
      userId: user.id,
      provider,
      providerAccountId: result.providerAccountId,
      accountLogin: result.accountLogin,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      scope: result.scope,
    });
    if (provider === "github") {
      await ensureGithubMediaRepo(user.id).catch((err) => {
        console.warn("[oauth] could not create GitHub media repo:", err instanceof Error ? err.message : err);
      });
    }
    await createSession(user.id, {
      ip: clientIp(request),
      userAgent: request.headers.get("user-agent") ?? undefined,
    });
    await recordAudit(user.id, "auth.oauth.login", { provider }, clientIp(request));
    return redirectTo(safeNext(saved.next));
  } catch (error) {
    const message =
      error instanceof ApiError
        ? error.message
        : error instanceof Error
          ? error.message
          : "Sign-in failed.";
    return fail(message);
  }
}

export const runtime = "nodejs";
