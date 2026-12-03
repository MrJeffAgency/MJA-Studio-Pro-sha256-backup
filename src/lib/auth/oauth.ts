import { and, eq } from "drizzle-orm";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/api";
import { db } from "@/lib/db";
import { oauthAccounts } from "@/lib/db/schema";
import { encryptSecret, hmacSha256, safeEqual } from "@/lib/crypto";

export type OAuthLoginProvider = "google" | "github";

export interface OAuthStatePayload {
  state: string;
  provider: OAuthLoginProvider;
  intent: "login" | "connect";
  next: string;
  userId?: string;
}

/** Signed, short-lived OAuth state stored in an HTTP-only cookie. */
export function encodeOAuthState(payload: OAuthStatePayload): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${body}.${hmacSha256(env.authSecret, body)}`;
}

export function decodeOAuthState(value: string): OAuthStatePayload | null {
  const [body, signature] = value.split(".");
  if (!body || !signature) return null;
  if (!safeEqual(hmacSha256(env.authSecret, body), signature)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as OAuthStatePayload;
    if (!parsed.state || !parsed.provider || (parsed.intent !== "login" && parsed.intent !== "connect")) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function loginProviderConfigured(provider: OAuthLoginProvider): boolean {
  if (provider === "google") {
    return Boolean(env.google.clientId && env.google.clientSecret);
  }
  return Boolean(env.github.clientId && env.github.clientSecret);
}

export function loginRedirectUri(provider: OAuthLoginProvider): string {
  return `${env.appUrl}/api/auth/oauth/${provider}/callback`;
}

export function loginAuthorizeUrl(provider: OAuthLoginProvider, state: string): string {
  if (provider === "google") {
    const params = new URLSearchParams({
      client_id: env.google.clientId,
      redirect_uri: loginRedirectUri("google"),
      response_type: "code",
      scope: "openid email profile",
      state,
      prompt: "select_account",
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
  }
  // `repo` lets MJA create the user's private media repository and store
  // assets on their own GitHub account. `read:user user:email` is identity.
  const params = new URLSearchParams({
    client_id: env.github.clientId,
    redirect_uri: loginRedirectUri("github"),
    scope: "repo read:user user:email",
    state,
  });
  return `https://github.com/login/oauth/authorize?${params}`;
}

interface GoogleProfile {
  email?: string;
  name?: string;
  picture?: string;
}

interface GithubProfile {
  id: number;
  login: string;
  name?: string;
  email?: string;
  avatar_url?: string;
}

export interface OAuthExchangeResult {
  providerAccountId: string;
  email: string;
  name: string;
  avatarUrl?: string;
  accountLogin?: string;
  accessToken: string;
  refreshToken?: string;
  scope?: string;
}

interface OAuthTokenResponse {
  access_token?: string;
  refresh_token?: string;
  scope?: string;
}

export async function exchangeLoginCode(
  provider: OAuthLoginProvider,
  code: string,
): Promise<OAuthExchangeResult> {
  if (provider === "google") {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.google.clientId,
        client_secret: env.google.clientSecret,
        redirect_uri: loginRedirectUri("google"),
        grant_type: "authorization_code",
      }),
    });
    const token = (await tokenResponse.json().catch(() => null)) as OAuthTokenResponse | null;
    if (!tokenResponse.ok || !token?.access_token) {
      throw new ApiError(502, "Google sign-in failed while exchanging the authorization code.");
    }
    const profileResponse = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${token.access_token}` },
    });
    const profile = (await profileResponse.json().catch(() => null)) as GoogleProfile | null;
    if (!profileResponse.ok || !profile?.email) {
      throw new ApiError(502, "Google did not return an email address for this account.");
    }
    return {
      providerAccountId: profile.email,
      email: profile.email,
      name: profile.name ?? profile.email.split("@")[0]!,
      avatarUrl: profile.picture,
      accessToken: token.access_token,
      refreshToken: token.refresh_token,
      scope: token.scope,
    };
  }

  const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      code,
      client_id: env.github.clientId,
      client_secret: env.github.clientSecret,
      redirect_uri: loginRedirectUri("github"),
    }),
  });
  const token = (await tokenResponse.json().catch(() => null)) as OAuthTokenResponse | null;
  if (!tokenResponse.ok || !token?.access_token) {
    throw new ApiError(502, "GitHub sign-in failed while exchanging the authorization code.");
  }
  const headers = {
    Authorization: `Bearer ${token.access_token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "MJA-Studio-Pro",
  };
  const profileResponse = await fetch("https://api.github.com/user", { headers });
  const profile = (await profileResponse.json().catch(() => null)) as GithubProfile | null;
  if (!profileResponse.ok || !profile) {
    throw new ApiError(502, "GitHub did not return a profile for this account.");
  }

  let email = profile.email ?? null;
  if (!email) {
    const emailsResponse = await fetch("https://api.github.com/user/emails", { headers });
    const emails = (await emailsResponse.json().catch(() => [])) as {
      email: string;
      primary: boolean;
      verified: boolean;
    }[];
    email =
      emails.find((e) => e.primary && e.verified)?.email ??
      emails.find((e) => e.verified)?.email ??
      null;
  }
  if (!email) {
    throw new ApiError(400, "Your GitHub account has no verified email address.");
  }
  return {
    providerAccountId: String(profile.id),
    email,
    name: profile.name ?? profile.login,
    avatarUrl: profile.avatar_url,
    accountLogin: profile.login,
    accessToken: token.access_token,
    refreshToken: token.refresh_token,
    scope: token.scope,
  };
}

/** Store/refresh the OAuth credentials used for a linked provider. */
export async function linkOAuthAccount(input: {
  userId: string;
  provider: OAuthLoginProvider;
  providerAccountId: string;
  accountLogin?: string;
  accessToken: string;
  refreshToken?: string;
  scope?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const [linkedToAnotherUser] = await db
    .select({ id: oauthAccounts.id, userId: oauthAccounts.userId })
    .from(oauthAccounts)
    .where(
      and(
        eq(oauthAccounts.provider, input.provider),
        eq(oauthAccounts.providerAccountId, input.providerAccountId),
      ),
    )
    .limit(1);
  if (linkedToAnotherUser && linkedToAnotherUser.userId !== input.userId) {
    throw new ApiError(
      409,
      "This provider account is already linked to another MJA Studio Pro account.",
      "oauth_already_linked",
    );
  }

  const [existingForUser] = await db
    .select({ id: oauthAccounts.id, metadata: oauthAccounts.metadata })
    .from(oauthAccounts)
    .where(and(eq(oauthAccounts.userId, input.userId), eq(oauthAccounts.provider, input.provider)))
    .limit(1);

  const values = {
    accountLogin: input.accountLogin ?? null,
    accessTokenEnc: encryptSecret(input.accessToken),
    refreshTokenEnc: input.refreshToken ? encryptSecret(input.refreshToken) : null,
    scope: input.scope ?? null,
    metadata: input.metadata ?? existingForUser?.metadata ?? {},
    updatedAt: new Date(),
  };

  if (existingForUser) {
    await db
      .update(oauthAccounts)
      .set({
        providerAccountId: input.providerAccountId,
        ...values,
      })
      .where(eq(oauthAccounts.id, existingForUser.id));
    return;
  }

  await db.insert(oauthAccounts).values({
    userId: input.userId,
    provider: input.provider,
    providerAccountId: input.providerAccountId,
    ...values,
  });
}
