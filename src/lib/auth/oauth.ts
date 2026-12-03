import { env } from "@/lib/env";
import { ApiError } from "@/lib/api";

export type OAuthLoginProvider = "google" | "github";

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
  const params = new URLSearchParams({
    client_id: env.github.clientId,
    redirect_uri: loginRedirectUri("github"),
    scope: "read:user user:email",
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

export async function exchangeLoginCode(
  provider: OAuthLoginProvider,
  code: string,
): Promise<{ providerAccountId: string; email: string; name: string; avatarUrl?: string }> {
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
    const token = (await tokenResponse.json().catch(() => null)) as
      | { access_token?: string }
      | null;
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
  const token = (await tokenResponse.json().catch(() => null)) as
    | { access_token?: string }
    | null;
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
  };
}
