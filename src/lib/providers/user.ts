import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { oauthAccounts, userAiProviders } from "@/lib/db/schema";
import { decryptSecret } from "@/lib/crypto";
import {
  fetchJson,
  ProviderError,
  type AIProvider,
  type ProviderContext,
  type TextInput,
  type TextResult,
} from "./types";

type UserAiKind = "google_gemini" | "github_models" | "openai_compatible";

const KIND_DEFAULTS: Record<UserAiKind, { baseUrl: string; model: string; label: string }> = {
  google_gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.0-flash",
    label: "Google Gemini",
  },
  github_models: {
    baseUrl: "https://models.github.ai/inference",
    model: "openai/gpt-4.1-mini",
    label: "GitHub Models",
  },
  openai_compatible: {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    label: "OpenAI Compatible",
  },
};

interface ChatResponse {
  choices?: { message?: { content?: string } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

function buildUserTextProvider(row: {
  kind: string;
  apiKeyEnc: string;
  baseUrl: string | null;
  textModel: string | null;
  label: string;
}): AIProvider {
  const kind = (row.kind in KIND_DEFAULTS ? row.kind : "openai_compatible") as UserAiKind;
  const defaults = KIND_DEFAULTS[kind];
  const baseUrl = (row.baseUrl || defaults.baseUrl).replace(/\/$/, "");
  const model = row.textModel || defaults.model;
  let apiKey = "";
  try {
    apiKey = decryptSecret(row.apiKeyEnc);
  } catch {
    apiKey = "";
  }
  const providerId = `user_${kind}` as any;
  return {
    info: {
      id: providerId,
      label: row.label || defaults.label,
      capabilities: ["text"],
      requiredEnv: [],
      description: `User-linked ${defaults.label} provider.`,
    },
    isConfigured() {
      return Boolean(apiKey && baseUrl);
    },
    missingConfig() {
      const missing: string[] = [];
      if (!apiKey) missing.push(`${kind} API key`);
      if (!baseUrl) missing.push(`${kind} base URL`);
      return missing;
    },
    async generateText(input: TextInput, ctx?: ProviderContext): Promise<TextResult> {
      if (!apiKey) throw new ProviderError(providerId, "not_configured", `${defaults.label} API key is not configured.`);
      const body = {
        model,
        messages: [
          ...(input.system ? [{ role: "system", content: input.system }] : []),
          { role: "user", content: input.prompt },
        ],
        ...(input.maxTokens ? { max_tokens: input.maxTokens } : {}),
        ...(input.jsonMode ? { response_format: { type: "json_object" } } : {}),
      };
      const data = await fetchJson<ChatResponse>(
        providerId,
        `${baseUrl}/chat/completions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify(body),
        },
        180_000,
      );
      const text = data.choices?.[0]?.message?.content?.trim();
      if (!text) throw new ProviderError(providerId, "provider_error", `${defaults.label} returned an empty response.`);
      ctx?.onProgress?.(90);
      return {
        text,
        usage: { inputTokens: data.usage?.prompt_tokens, outputTokens: data.usage?.completion_tokens },
        costCents: 0,
      };
    },
  };
}

/** Resolve a user-linked provider based on login provider (google->gemini, github->github models), then any default user provider. */
export async function resolveUserProvider(userId: string, capability: "text"): Promise<AIProvider | null> {
  if (capability !== "text") return null;
  const logins = await db.select({ provider: oauthAccounts.provider }).from(oauthAccounts).where(eq(oauthAccounts.userId, userId));
  const loginProviders = new Set(logins.map((l) => l.provider));

  const preferredKinds: UserAiKind[] = [];
  if (loginProviders.has("google")) preferredKinds.push("google_gemini");
  if (loginProviders.has("github")) preferredKinds.push("github_models");

  const rows = await db.select().from(userAiProviders).where(eq(userAiProviders.userId, userId));
  for (const kind of preferredKinds) {
    const row = rows.find((r) => r.kind === kind);
    if (row) {
      const p = buildUserTextProvider(row);
      if (p.isConfigured()) return p;
    }
  }
  const defaultRow = rows.find((r) => r.isDefault) ?? rows[0];
  if (defaultRow) {
    const p = buildUserTextProvider(defaultRow);
    if (p.isConfigured()) return p;
  }
  return null;
}
