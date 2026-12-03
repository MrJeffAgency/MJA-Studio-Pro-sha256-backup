import { env } from "@/lib/env";
import {
  fetchBuffer,
  fetchJson,
  ProviderError,
  type AIProvider,
  type MusicInput,
  type MusicResult,
  type ProviderContext,
  type VideoInput,
  type VideoResult,
} from "./types";

/**
 * Replicate adapter for music and video models. Model identifiers are fully
 * configurable (REPLICATE_MUSIC_MODEL / REPLICATE_VIDEO_MODEL) and may be
 * either "owner/model" or "owner/model:version".
 */

interface Prediction {
  id: string;
  status: "starting" | "processing" | "succeeded" | "failed" | "canceled";
  output?: unknown;
  error?: string | null;
  urls?: { get?: string };
  metrics?: { predict_time?: number };
}

function headers() {
  return {
    Authorization: `Bearer ${env.replicate.apiToken}`,
    "Content-Type": "application/json",
  };
}

function createUrl(model: string): { url: string; body: Record<string, unknown> } {
  if (model.includes(":")) {
    const [name, version] = model.split(":");
    return {
      url: "https://api.replicate.com/v1/predictions",
      body: { version, input: {} },
    };
  }
  return {
    url: `https://api.replicate.com/v1/models/${model}/predictions`,
    body: { input: {} },
  };
}

async function createPrediction(model: string, input: Record<string, unknown>): Promise<Prediction> {
  const { url, body } = createUrl(model);
  return fetchJson<Prediction>("replicate", url, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ ...body, input }),
  });
}

async function waitForPrediction(
  provider: AIProvider,
  prediction: Prediction,
  ctx: ProviderContext | undefined,
  maxMs = 12 * 60 * 1000,
): Promise<Prediction> {
  const started = Date.now();
  let current = prediction;
  while (current.status === "starting" || current.status === "processing") {
    if (Date.now() - started > maxMs) {
      throw new ProviderError(
        "replicate",
        "timeout",
        "The provider is still processing after 12 minutes. The generation was not charged again; try a smaller duration.",
        true,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
    current = await fetchJson<Prediction>(
      "replicate",
      `https://api.replicate.com/v1/predictions/${prediction.id}`,
      { headers: headers() },
    );
    const elapsed = (Date.now() - started) / maxMs;
    ctx?.onProgress?.(Math.min(88, Math.round(elapsed * 100)));
  }
  if (current.status === "failed") {
    throw new ProviderError(
      "replicate",
      "provider_error",
      current.error ?? "The provider reported that generation failed.",
      false,
    );
  }
  if (current.status === "canceled") {
    throw new ProviderError("replicate", "provider_error", "Generation was canceled.", false);
  }
  return current;
}

function firstUrl(output: unknown): string | null {
  if (typeof output === "string") return output;
  if (Array.isArray(output)) {
    const first = output.find((v) => typeof v === "string");
    if (typeof first === "string") return first;
    for (const item of output) {
      const nested = firstUrl(item);
      if (nested) return nested;
    }
  }
  if (output && typeof output === "object") {
    const obj = output as Record<string, unknown>;
    for (const key of ["url", "video", "audio", "output", "mp4"]) {
      if (typeof obj[key] === "string") return obj[key] as string;
    }
  }
  return null;
}

export const replicateProvider: AIProvider = {
  info: {
    id: "replicate",
    label: "Replicate",
    capabilities: ["music", "video"],
    requiredEnv: ["REPLICATE_API_TOKEN", "REPLICATE_MUSIC_MODEL", "REPLICATE_VIDEO_MODEL"],
    description:
      "Hosted music and video generation models. Choose the exact model versions your account can run.",
  },

  isConfigured() {
    return Boolean(env.replicate.apiToken && (env.replicate.musicModel || env.replicate.videoModel));
  },

  missingConfig() {
    const missing: string[] = [];
    if (!env.replicate.apiToken) missing.push("REPLICATE_API_TOKEN");
    if (!env.replicate.musicModel) missing.push("REPLICATE_MUSIC_MODEL");
    if (!env.replicate.videoModel) missing.push("REPLICATE_VIDEO_MODEL");
    return missing;
  },

  async generateMusic(input: MusicInput, ctx?: ProviderContext): Promise<MusicResult> {
    if (!env.replicate.apiToken || !env.replicate.musicModel) {
      throw new ProviderError(
        "replicate",
        "not_configured",
        "Music generation needs REPLICATE_API_TOKEN and REPLICATE_MUSIC_MODEL.",
      );
    }
    const isMusicGen = env.replicate.musicModel.includes("musicgen");
    const promptParts = [input.prompt];
    if (input.style) promptParts.push(`Style: ${input.style}.`);
    if (input.mood) promptParts.push(`Mood: ${input.mood}.`);
    if (input.instrumental) promptParts.push("Instrumental only, no vocals.");
    if (input.lyrics) promptParts.push(`Lyrics:\n${input.lyrics}`);

    const providerInput: Record<string, unknown> = {
      prompt: promptParts.join(" "),
      duration: input.durationSeconds,
      output_format: "mp3",
    };
    if (isMusicGen) {
      providerInput.model_version = "stereo-large";
      providerInput.normalization_strategy = "loudness";
    }

    ctx?.onProgress?.(5, "Submitting to Replicate");
    const prediction = await createPrediction(env.replicate.musicModel, providerInput);
    ctx?.onProgress?.(15, "Generating music");
    const done = await waitForPrediction(this, prediction, ctx);
    const url = firstUrl(done.output);
    if (!url) {
      throw new ProviderError(
        "replicate",
        "provider_error",
        "The music model returned no downloadable audio. Check that the configured model outputs an audio file.",
      );
    }
    ctx?.onProgress?.(92, "Downloading audio");
    const file = await fetchBuffer("replicate", url, { method: "GET" }, 300_000);
    let mime = file.contentType.split(";")[0]!.trim();
    if (!mime.startsWith("audio/")) {
      if (file.data.subarray(0, 3).toString() === "ID3") mime = "audio/mpeg";
      else if (file.data.subarray(0, 4).toString() === "RIFF") mime = "audio/wav";
      else if (file.data.subarray(4, 8).toString() === "ftyp") mime = "audio/mp4";
      else {
        throw new ProviderError(
          "replicate",
          "provider_error",
          "The configured music model did not return a supported audio file.",
        );
      }
    }
    return { audio: file.data, mimeType: mime, costCents: 20, raw: { predictionId: done.id } };
  },

  async generateVideo(input: VideoInput, ctx?: ProviderContext): Promise<VideoResult> {
    if (!env.replicate.apiToken || !env.replicate.videoModel) {
      throw new ProviderError(
        "replicate",
        "not_configured",
        "Video generation needs REPLICATE_API_TOKEN and REPLICATE_VIDEO_MODEL.",
      );
    }
    const providerInput: Record<string, unknown> = {
      prompt: input.prompt,
      aspect_ratio: input.aspectRatio,
      duration: input.durationSeconds,
      ...(input.resolution ? { resolution: input.resolution } : {}),
    };
    if (input.sourceImage) {
      providerInput.image =
        `data:${input.sourceImage.mimeType};base64,${input.sourceImage.data.toString("base64")}`;
    }

    ctx?.onProgress?.(5, "Submitting to Replicate");
    const prediction = await createPrediction(env.replicate.videoModel, providerInput);
    ctx?.onProgress?.(12, "Rendering video");
    const done = await waitForPrediction(this, prediction, ctx);
    const url = firstUrl(done.output);
    if (!url) {
      throw new ProviderError(
        "replicate",
        "provider_error",
        "The video model returned no downloadable video. Check that the configured model outputs an MP4 file.",
      );
    }
    ctx?.onProgress?.(92, "Downloading video");
    const file = await fetchBuffer("replicate", url, { method: "GET" }, 600_000);
    let mime = file.contentType.split(";")[0]!.trim();
    if (!mime.startsWith("video/")) {
      if (file.data.subarray(4, 8).toString() === "ftyp") mime = "video/mp4";
      else if (file.data.subarray(0, 4).toString() === "webm") mime = "video/webm";
      else {
        throw new ProviderError(
          "replicate",
          "provider_error",
          "The configured video model did not return a supported video file.",
        );
      }
    }
    return { video: file.data, mimeType: mime, costCents: 80, raw: { predictionId: done.id } };
  },
};
