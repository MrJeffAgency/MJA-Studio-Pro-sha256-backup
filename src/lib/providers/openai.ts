import { env } from "@/lib/env";
import {
  fetchBuffer,
  fetchJson,
  ProviderError,
  type AIProvider,
  type ImageInput,
  type ImageResult,
  type ProviderContext,
  type SpeechInput,
  type SpeechResult,
  type TextInput,
  type TextResult,
  type TranscriptionInput,
  type TranscriptionResult,
} from "./types";

/**
 * OpenAI adapter (also works with OpenAI-compatible gateways via
 * OPENAI_BASE_URL). Capabilities: text, image, speech, transcription.
 */

const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

function authHeaders() {
  return {
    Authorization: `Bearer ${env.openai.apiKey}`,
    "Content-Type": "application/json",
  };
}

function imageSize(aspectRatio: string): string {
  switch (aspectRatio) {
    case "16:9":
    case "3:2":
    case "4:3":
    case "4:5":
      return "1536x1024";
    case "9:16":
    case "2:3":
    case "3:4":
    case "1:1":
    default:
      return aspectRatio === "1:1" ? "1024x1024" : "1024x1536";
  }
}

interface ChatResponse {
  choices?: { message?: { content?: string } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

interface ImagesResponse {
  data?: { b64_json?: string; url?: string }[];
  usage?: { total_tokens?: number };
}

export const openaiProvider: AIProvider = {
  info: {
    id: "openai",
    label: "OpenAI",
    capabilities: ["text", "image", "speech", "transcription"],
    requiredEnv: ["OPENAI_API_KEY"],
    description:
      "Script/story generation, image generation, narration and transcription through OpenAI.",
  },

  isConfigured() {
    return Boolean(env.openai.apiKey);
  },

  missingConfig() {
    return env.openai.apiKey ? [] : ["OPENAI_API_KEY"];
  },

  async generateText(input: TextInput, ctx?: ProviderContext): Promise<TextResult> {
    if (!this.isConfigured()) {
      throw new ProviderError("openai", "not_configured", "OPENAI_API_KEY is not configured.");
    }
    const body = {
      model: env.openai.textModel,
      messages: [
        ...(input.system ? [{ role: "system", content: input.system }] : []),
        { role: "user", content: input.prompt },
      ],
      max_tokens: input.maxTokens ?? 2000,
      ...(input.jsonMode ? { response_format: { type: "json_object" } } : {}),
    };
    const data = await fetchJson<ChatResponse>(
      "openai",
      `${env.openai.baseUrl}/chat/completions`,
      { method: "POST", headers: authHeaders(), body: JSON.stringify(body) },
      120_000,
    );
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new ProviderError("openai", "provider_error", "OpenAI returned an empty response.");
    }
    ctx?.onProgress?.(90);
    return {
      text,
      usage: {
        inputTokens: data.usage?.prompt_tokens,
        outputTokens: data.usage?.completion_tokens,
      },
      costCents: Math.max(1, Math.ceil(((data.usage?.prompt_tokens ?? 0) + (data.usage?.completion_tokens ?? 0)) / 2000)),
    };
  },

  async generateImage(input: ImageInput, ctx?: ProviderContext): Promise<ImageResult> {
    if (!this.isConfigured()) {
      throw new ProviderError("openai", "not_configured", "OPENAI_API_KEY is not configured.");
    }
    const size = imageSize(input.aspectRatio);
    const count = Math.min(Math.max(1, input.count), 4);

    let response: ImagesResponse;
    if (input.sourceImage) {
      if (input.sourceImage.data.byteLength > MAX_IMAGE_BYTES) {
        throw new ProviderError("openai", "validation", "Source image exceeds the 25MB edit limit.");
      }
      const form = new FormData();
      form.append("model", env.openai.imageModel);
      form.append("prompt", input.prompt);
      form.append("n", String(count));
      form.append("size", size);
      form.append(
        "image",
        new Blob([new Uint8Array(input.sourceImage.data)], { type: input.sourceImage.mimeType }),
        `source.${input.sourceImage.mimeType.split("/")[1] ?? "png"}`,
      );
      response = await fetchJson<ImagesResponse>(
        "openai",
        `${env.openai.baseUrl}/images/edits`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${env.openai.apiKey}` },
          body: form,
        },
        300_000,
      );
    } else {
      response = await fetchJson<ImagesResponse>(
        "openai",
        `${env.openai.baseUrl}/images/generations`,
        {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({
            model: env.openai.imageModel,
            prompt: input.prompt,
            n: count,
            size,
          }),
        },
        300_000,
      );
    }

    const images: ImageResult["images"] = [];
    for (const item of response.data ?? []) {
      if (item.b64_json) {
        images.push({ data: Buffer.from(item.b64_json, "base64"), mimeType: "image/png" });
      } else if (item.url) {
        const downloaded = await fetchBuffer("openai", item.url, { method: "GET" }, 120_000);
        images.push({
          data: downloaded.data,
          mimeType: downloaded.contentType.startsWith("image/")
            ? downloaded.contentType
            : "image/png",
        });
      }
    }
    if (!images.length) {
      throw new ProviderError("openai", "provider_error", "OpenAI returned no images.");
    }
    ctx?.onProgress?.(95);
    return { images, costCents: 5 * images.length };
  },

  async generateSpeech(input: SpeechInput, ctx?: ProviderContext): Promise<SpeechResult> {
    if (!this.isConfigured()) {
      throw new ProviderError("openai", "not_configured", "OPENAI_API_KEY is not configured.");
    }
    const format = input.format ?? "mp3";
    const downloaded = await fetchBuffer(
      "openai",
      `${env.openai.baseUrl}/audio/speech`,
      {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          model: env.openai.ttsModel,
          voice: input.voice || env.openai.ttsVoice,
          input: input.text,
          response_format: format,
          ...(input.speed ? { speed: input.speed } : {}),
        }),
      },
      300_000,
    );
    if (!downloaded.data.byteLength) {
      throw new ProviderError("openai", "provider_error", "OpenAI returned empty audio.");
    }
    ctx?.onProgress?.(90);
    return {
      audio: downloaded.data,
      mimeType: format === "wav" ? "audio/wav" : format === "opus" ? "audio/ogg" : "audio/mpeg",
      costCents: 2,
    };
  },

  async transcribe(input: TranscriptionInput, ctx?: ProviderContext): Promise<TranscriptionResult> {
    if (!this.isConfigured()) {
      throw new ProviderError("openai", "not_configured", "OPENAI_API_KEY is not configured.");
    }
    const form = new FormData();
    form.append("model", env.openai.transcribeModel);
    form.append(
      "file",
      new Blob([new Uint8Array(input.audio)], { type: input.mimeType }),
      input.filename,
    );
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "segment");
    if (input.language) form.append("language", input.language);

    const data = await fetchJson<{
      text?: string;
      segments?: { start?: number; end?: number; text?: string }[];
      language?: string;
    }>(
      "openai",
      `${env.openai.baseUrl}/audio/transcriptions`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${env.openai.apiKey}` },
        body: form,
      },
      600_000,
    );
    ctx?.onProgress?.(85);
    const segments = (data.segments ?? []).map((s) => ({
      start: Number(s.start ?? 0),
      end: Number(s.end ?? 0),
      text: (s.text ?? "").trim(),
    }));
    return {
      text: data.text?.trim() ?? segments.map((s) => s.text).join(" "),
      segments,
      language: data.language,
      costCents: 2,
    };
  },
};
