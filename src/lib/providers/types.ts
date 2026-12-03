export type ProviderCapability =
  | "text"
  | "image"
  | "speech"
  | "transcription"
  | "music"
  | "video";

export type ProviderId = "openai" | "stability" | "replicate" | "mja_server" | "user_google_gemini" | "user_github_models" | "user_openai_compatible";

export interface ProviderInfo {
  id: ProviderId | string;
  label: string;
  capabilities: ProviderCapability[];
  requiredEnv: string[];
  description: string;
}

export interface ProviderContext {
  onProgress?: (percent: number, note?: string) => void | Promise<void>;
  signal?: AbortSignal;
}

export class ProviderError extends Error {
  code:
    | "not_configured"
    | "auth"
    | "rate_limit"
    | "validation"
    | "provider_error"
    | "timeout"
    | "unsupported";
  retryable: boolean;
  provider: string;

  constructor(
    provider: string,
    code: ProviderError["code"],
    message: string,
    retryable = false,
  ) {
    super(message);
    this.name = "ProviderError";
    this.provider = provider;
    this.code = code;
    this.retryable = retryable;
  }
}

/* ------------------------------- Inputs --------------------------------- */

export interface TextInput {
  prompt: string;
  system?: string;
  maxTokens?: number;
  jsonMode?: boolean;
}

export interface TextResult {
  text: string;
  usage?: { inputTokens?: number; outputTokens?: number };
  costCents?: number;
}

export interface ImageInput {
  prompt: string;
  negativePrompt?: string;
  aspectRatio: string;
  count: number;
  sourceImage?: { data: Buffer; mimeType: string };
  style?: string;
}

export interface ImageResult {
  images: { data: Buffer; mimeType: string }[];
  costCents?: number;
}

export interface SpeechInput {
  text: string;
  voice?: string;
  format?: "mp3" | "wav" | "opus";
  speed?: number;
}

export interface SpeechResult {
  audio: Buffer;
  mimeType: string;
  costCents?: number;
}

export interface TranscriptionInput {
  audio: Buffer;
  mimeType: string;
  filename: string;
  language?: string;
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface TranscriptionResult {
  text: string;
  segments: TranscriptSegment[];
  language?: string;
  costCents?: number;
}

export interface MusicInput {
  prompt: string;
  lyrics?: string;
  instrumental: boolean;
  durationSeconds: number;
  style?: string;
  mood?: string;
}

export interface MusicResult {
  audio: Buffer;
  mimeType: string;
  costCents?: number;
  raw?: unknown;
}

export interface VideoInput {
  prompt: string;
  aspectRatio: string;
  durationSeconds: number;
  resolution?: string;
  sourceImage?: { data: Buffer; mimeType: string };
}

export interface VideoResult {
  video: Buffer;
  mimeType: string;
  costCents?: number;
  raw?: unknown;
}

export interface AIProvider {
  info: ProviderInfo;
  isConfigured(): boolean;
  missingConfig(): string[];
  generateText?(input: TextInput, ctx?: ProviderContext): Promise<TextResult>;
  generateImage?(input: ImageInput, ctx?: ProviderContext): Promise<ImageResult>;
  generateSpeech?(input: SpeechInput, ctx?: ProviderContext): Promise<SpeechResult>;
  transcribe?(input: TranscriptionInput, ctx?: ProviderContext): Promise<TranscriptionResult>;
  generateMusic?(input: MusicInput, ctx?: ProviderContext): Promise<MusicResult>;
  generateVideo?(input: VideoInput, ctx?: ProviderContext): Promise<VideoResult>;
}

export function assertProviderError(status: number, provider: string, body: string): ProviderError {
  let message = body.slice(0, 400);
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
    if (typeof parsed.error === "string") message = parsed.error;
    else if (parsed.error?.message) message = parsed.error.message;
    else if (parsed.message) message = parsed.message;
  } catch {
    /* keep raw snippet */
  }
  if (status === 401 || status === 403) {
    return new ProviderError(
      provider,
      "auth",
      `${provider} rejected the API credentials. Check the server configuration.`,
      false,
    );
  }
  if (status === 429) {
    return new ProviderError(
      provider,
      "rate_limit",
      `${provider} is rate limiting requests. Try again shortly.`,
      true,
    );
  }
  if (status === 400 || status === 422) {
    return new ProviderError(provider, "validation", `${provider}: ${message}`, false);
  }
  return new ProviderError(provider, "provider_error", `${provider}: ${message}`, status >= 500);
}

export async function fetchJson<T>(
  provider: string,
  url: string,
  init: RequestInit,
  timeoutMs = 180_000,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    if (!response.ok) {
      throw assertProviderError(response.status, provider, await response.text());
    }
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new ProviderError(provider, "timeout", `${provider} request timed out.`, true);
    }
    throw new ProviderError(
      provider,
      "provider_error",
      `${provider} could not be reached: ${error instanceof Error ? error.message : "network error"}`,
      true,
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchBuffer(
  provider: string,
  url: string,
  init: RequestInit,
  timeoutMs = 180_000,
): Promise<{ data: Buffer; contentType: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    if (!response.ok) {
      throw assertProviderError(response.status, provider, await response.text());
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    return {
      data: buffer,
      contentType: response.headers.get("content-type") ?? "application/octet-stream",
    };
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new ProviderError(provider, "timeout", `${provider} download timed out.`, true);
    }
    throw new ProviderError(
      provider,
      "provider_error",
      `${provider} download failed: ${error instanceof Error ? error.message : "network error"}`,
      true,
    );
  } finally {
    clearTimeout(timer);
  }
}
