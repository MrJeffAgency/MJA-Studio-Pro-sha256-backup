import { env } from "@/lib/env";
import {
  fetchJson,
  ProviderError,
  type AIProvider,
  type ProviderContext,
  type TextInput,
  type TextResult,
} from "./types";

/**
 * MJA Server adapter (OpenAI-compatible). Used for local/testing AI runs.
 * Configure MJA_SERVER_BASE_URL (e.g. http://127.0.0.1:8083/v1).
 */
interface ChatResponse {
  choices?: { message?: { content?: string } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

function headers() {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (env.mjaServer.apiKey) h.Authorization = `Bearer ${env.mjaServer.apiKey}`;
  return h;
}

export const mjaServerProvider: AIProvider = {
  info: {
    id: "mja_server",
    label: "MJA Server",
    capabilities: ["text"],
    requiredEnv: ["MJA_SERVER_BASE_URL"],
    description: "Local/testing OpenAI-compatible MJA server for text generation.",
  },

  isConfigured() {
    return Boolean(env.mjaServer.baseUrl);
  },

  missingConfig() {
    return env.mjaServer.baseUrl ? [] : ["MJA_SERVER_BASE_URL"];
  },

  async generateText(input: TextInput, ctx?: ProviderContext): Promise<TextResult> {
    if (!this.isConfigured()) {
      throw new ProviderError("mja_server", "not_configured", "MJA_SERVER_BASE_URL is not configured.");
    }
    const body = {
      model: env.mjaServer.textModel,
      messages: [
        ...(input.system ? [{ role: "system", content: input.system }] : []),
        { role: "user", content: input.prompt },
      ],
      ...(input.maxTokens ? { max_tokens: input.maxTokens } : {}),
      ...(input.jsonMode ? { response_format: { type: "json_object" } } : {}),
    };
    const data = await fetchJson<ChatResponse>(
      "mja_server",
      `${env.mjaServer.baseUrl}/chat/completions`,
      { method: "POST", headers: headers(), body: JSON.stringify(body) },
      180_000,
    );
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new ProviderError("mja_server", "provider_error", "MJA Server returned an empty response.");
    }
    ctx?.onProgress?.(90);
    return {
      text,
      usage: {
        inputTokens: data.usage?.prompt_tokens,
        outputTokens: data.usage?.completion_tokens,
      },
      costCents: 0,
    };
  },
};
