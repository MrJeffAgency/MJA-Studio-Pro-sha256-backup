import { env } from "@/lib/env";
import {
  fetchBuffer,
  ProviderError,
  type AIProvider,
  type ImageInput,
  type ImageResult,
  type ProviderContext,
} from "./types";

/**
 * Stability AI text-to-image / image-to-image adapter.
 * API reference: https://platform.stability.ai/docs/api-reference
 */

const ASPECTS = new Set(["1:1", "16:9", "3:2", "2:3", "4:5", "5:4", "9:16", "9:21"]);

function aspect(input: string): string {
  return ASPECTS.has(input) ? input : "1:1";
}

interface ImagePayload {
  data: Buffer;
  mimeType: string;
}

async function requestImage(
  endpoint: string,
  form: FormData,
): Promise<ImagePayload> {
  const result = await fetchBuffer(
    "stability",
    `https://api.stability.ai/v2beta/stable-image/generate/${endpoint}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.stability.apiKey}`,
        Accept: "image/*",
      },
      body: form,
    },
    300_000,
  );
  const contentType = result.contentType.split(";")[0]!.trim();
  if (!contentType.startsWith("image/")) {
    throw new ProviderError(
      "stability",
      "provider_error",
      "Stability returned a non-image response. Check the selected model and account access.",
    );
  }
  return { data: result.data, mimeType: contentType };
}

export const stabilityProvider: AIProvider = {
  info: {
    id: "stability",
    label: "Stability AI",
    capabilities: ["image"],
    requiredEnv: ["STABILITY_API_KEY"],
    description: "Alternative text-to-image and image-to-image generation with Stable Image.",
  },

  isConfigured() {
    return Boolean(env.stability.apiKey);
  },

  missingConfig() {
    return env.stability.apiKey ? [] : ["STABILITY_API_KEY"];
  },

  async generateImage(input: ImageInput, ctx?: ProviderContext): Promise<ImageResult> {
    if (!this.isConfigured()) {
      throw new ProviderError("stability", "not_configured", "STABILITY_API_KEY is not configured.");
    }
    const useEdit = Boolean(input.sourceImage);
    const endpoint = useEdit ? "sd3" : env.stability.imageModel === "core" ? "core" : env.stability.imageModel;
    const images: ImageResult["images"] = [];
    const count = Math.min(Math.max(1, input.count), 4);

    for (let i = 0; i < count; i++) {
      const form = new FormData();
      form.append("prompt", input.prompt);
      if (input.negativePrompt) form.append("negative_prompt", input.negativePrompt);
      form.append("aspect_ratio", aspect(input.aspectRatio));
      form.append("output_format", "png");
      if (useEdit && input.sourceImage) {
        form.append(
          "image",
          new Blob([new Uint8Array(input.sourceImage.data)], { type: input.sourceImage.mimeType }),
          "source.png",
        );
        form.append("strength", "0.7");
        form.append("model", "sd3.5-flash");
      }
      images.push(await requestImage(endpoint, form));
      ctx?.onProgress?.(40 + Math.round(((i + 1) / count) * 50));
    }
    return { images, costCents: 4 * images.length };
  },
};
