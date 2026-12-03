import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { socialAccounts, type SocialAccount } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/api";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { readObject } from "@/lib/storage";

/**
 * YouTube Data API integration. Tokens are encrypted at rest with
 * APP_ENCRYPTION_KEY and only decrypted inside server-side worker code.
 * Refresh tokens are never placed in API responses or logs.
 */

export const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
];

export function youtubeConfigured(): boolean {
  return Boolean(env.youtube.clientId && env.youtube.clientSecret);
}

export function youtubeAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: env.youtube.clientId,
    redirect_uri: env.youtube.redirectUri,
    response_type: "code",
    scope: YOUTUBE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  const payload = (await response.json().catch(() => null)) as TokenResponse | null;
  if (!response.ok || !payload?.access_token) {
    throw new ApiError(
      502,
      "YouTube authorization could not be completed. Please reconnect the channel.",
      "youtube_token_error",
    );
  }
  return payload;
}

export async function exchangeYoutubeCode(code: string) {
  return tokenRequest({
    code,
    client_id: env.youtube.clientId,
    client_secret: env.youtube.clientSecret,
    redirect_uri: env.youtube.redirectUri,
    grant_type: "authorization_code",
  });
}

export async function fetchYoutubeChannel(accessToken: string) {
  const response = await fetch(
    "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  const payload = (await response.json().catch(() => null)) as
    | {
        items?: {
          id: string;
          snippet?: {
            title?: string;
            customUrl?: string;
            thumbnails?: { default?: { url?: string } };
          };
        }[];
        error?: { message?: string };
      }
    | null;
  if (!response.ok) {
    throw new ApiError(
      502,
      payload?.error?.message ?? "Could not read the YouTube channel for this account.",
      "youtube_channel_error",
    );
  }
  const channel = payload?.items?.[0];
  if (!channel) {
    throw new ApiError(
      400,
      "This Google account has no YouTube channel. Create one first, then reconnect.",
      "youtube_no_channel",
    );
  }
  return {
    id: channel.id,
    name: channel.snippet?.title ?? "YouTube channel",
    avatarUrl: channel.snippet?.thumbnails?.default?.url,
  };
}

export async function storeYoutubeAccount(
  userId: string,
  tokens: TokenResponse,
  channel: { id: string; name: string; avatarUrl?: string },
) {
  if (!tokens.access_token) throw new ApiError(502, "YouTube did not return an access token.");
  const expiresAt = new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000);
  const values = {
    userId,
    provider: "youtube",
    providerAccountId: channel.id,
    name: channel.name,
    avatarUrl: channel.avatarUrl ?? null,
    accessTokenEnc: encryptSecret(tokens.access_token),
    refreshTokenEnc: tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null,
    tokenExpiresAt: expiresAt,
    scopes: tokens.scope ?? YOUTUBE_SCOPES.join(" "),
    status: "active",
    updatedAt: new Date(),
  };

  const [existing] = await db
    .select()
    .from(socialAccounts)
    .where(eq(socialAccounts.providerAccountId, channel.id))
    .limit(1);

  if (existing && existing.userId === userId) {
    const [updated] = await db
      .update(socialAccounts)
      .set({
        ...values,
        refreshTokenEnc: values.refreshTokenEnc ?? existing.refreshTokenEnc,
      })
      .where(eq(socialAccounts.id, existing.id))
      .returning();
    return updated!;
  }

  const [created] = await db
    .insert(socialAccounts)
    .values(values)
    .returning();
  return created!;
}

async function accessTokenFor(account: SocialAccount): Promise<string> {
  if (account.tokenExpiresAt && account.tokenExpiresAt.getTime() > Date.now() + 60_000) {
    return decryptSecret(account.accessTokenEnc);
  }
  if (!account.refreshTokenEnc) {
    await db
      .update(socialAccounts)
      .set({ status: "expired", updatedAt: new Date() })
      .where(eq(socialAccounts.id, account.id));
    throw new ApiError(
      401,
      "The YouTube connection has expired and cannot be refreshed. Reconnect the channel.",
      "youtube_reconnect_required",
    );
  }

  const refreshed = await tokenRequest({
    refresh_token: decryptSecret(account.refreshTokenEnc),
    client_id: env.youtube.clientId,
    client_secret: env.youtube.clientSecret,
    grant_type: "refresh_token",
  });
  const expiresAt = new Date(Date.now() + (refreshed.expires_in ?? 3600) * 1000);
  await db
    .update(socialAccounts)
    .set({
      accessTokenEnc: encryptSecret(refreshed.access_token!),
      tokenExpiresAt: expiresAt,
      status: "active",
      updatedAt: new Date(),
    })
    .where(eq(socialAccounts.id, account.id));
  return refreshed.access_token!;
}

export interface YoutubeUploadInput {
  account: SocialAccount;
  storageKey: string;
  title: string;
  description: string;
  privacy: "private" | "unlisted" | "public";
  onProgress?: (percent: number) => Promise<void> | void;
}

export async function uploadToYoutube(input: YoutubeUploadInput): Promise<{ videoId: string }> {
  const token = await accessTokenFor(input.account);
  const data = await readObject(input.storageKey);

  const startResponse = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "X-Upload-Content-Type": "video/*",
        "X-Upload-Content-Length": String(data.byteLength),
      },
      body: JSON.stringify({
        snippet: {
          title: input.title.slice(0, 100),
          description: (input.description ?? "").slice(0, 5000),
          categoryId: "22",
        },
        status: {
          privacyStatus: input.privacy,
          selfDeclaredMadeForKids: false,
        },
      }),
    },
  );

  if (!startResponse.ok) {
    const error = await startResponse.text().catch(() => "");
    throw new ApiError(
      502,
      `YouTube rejected the upload request (${startResponse.status}). ${sanitize(error)}`,
      "youtube_upload_rejected",
    );
  }
  const location = startResponse.headers.get("location");
  if (!location) {
    throw new ApiError(502, "YouTube did not provide an upload session.", "youtube_upload_error");
  }

  await input.onProgress?.(15);
  // Upload as a single resumable request. Videos are limited by MAX_UPLOAD_MB.
  const uploadResponse = await fetch(location, {
    method: "PUT",
    headers: {
      "Content-Type": "video/*",
      "Content-Length": String(data.byteLength),
    },
    body: new Uint8Array(data),
  });
  await input.onProgress?.(95);

  const payload = (await uploadResponse.json().catch(() => null)) as
    | { id?: string; error?: { message?: string } }
    | null;
  if (!uploadResponse.ok || !payload?.id) {
    throw new ApiError(
      502,
      `YouTube upload failed (${uploadResponse.status}). ${payload?.error?.message ?? ""}`.trim(),
      "youtube_upload_failed",
    );
  }
  return { videoId: payload.id };
}

function sanitize(message: string): string {
  return message.replace(/Bearer\s+[A-Za-z0-9._-]+/g, "Bearer [redacted]").slice(0, 300);
}
