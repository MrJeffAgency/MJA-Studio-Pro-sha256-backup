import { env } from "@/lib/env";
import { openaiProvider } from "./openai";
import { stabilityProvider } from "./stability";
import { replicateProvider } from "./replicate";
import { mjaServerProvider } from "./mja-server";
import { resolveUserProvider } from "./user";
import {
  ProviderError,
  type AIProvider,
  type ProviderCapability,
  type ProviderId,
} from "./types";

export const providers: AIProvider[] = [
  mjaServerProvider,
  openaiProvider,
  stabilityProvider,
  replicateProvider,
];

export function getProvider(id: string): AIProvider | undefined {
  return providers.find((p) => p.info.id === id);
}

export function providersFor(capability: ProviderCapability): AIProvider[] {
  return providers.filter((p) => p.info.capabilities.includes(capability));
}

/**
 * Resolve a usable provider for a capability. Honours an explicit preference,
 * otherwise chooses the first configured provider in registry order.
 */
export function resolveProvider(
  capability: ProviderCapability,
  preferred?: string,
): AIProvider {
  if (preferred) {
    const provider = getProvider(preferred);
    if (!provider) {
      throw new ProviderError(
        preferred,
        "unsupported",
        `Unknown provider "${preferred}".`,
      );
    }
    if (!provider.info.capabilities.includes(capability)) {
      throw new ProviderError(
        preferred,
        "unsupported",
        `${provider.info.label} does not support ${capability} generation.`,
      );
    }
    if (!provider.isConfigured()) {
      throw new ProviderError(
        preferred,
        "not_configured",
        `${provider.info.label} is not configured. Missing: ${provider.missingConfig().join(", ")}.`,
      );
    }
    return provider;
  }

  const candidates = providersFor(capability);
  const configured = candidates.find((p) => p.isConfigured() && hasMethod(p, capability));
  if (configured) return configured;

  const missing = candidates.flatMap((p) => p.missingConfig());
  throw new ProviderError(
    capability,
    "not_configured",
    `No AI provider is configured for ${capability} generation. Add ${missing.join(", ")} to your environment to enable it.`,
  );
}

/**
 * User-aware resolution: prefer the user's linked AI key (Google login -> Gemini, GitHub -> GitHub Models),
 * then fall back to system providers (including MJA server for testing).
 */
export async function resolveProviderForUser(
  userId: string,
  capability: ProviderCapability,
  preferred?: string,
): Promise<AIProvider> {
  if (preferred) return resolveProvider(capability, preferred);
  if (capability === "text") {
    const userProvider = await resolveUserProvider(userId, "text").catch(() => null);
    if (userProvider) return userProvider;
  }
  return resolveProvider(capability);
}

function hasMethod(provider: AIProvider, capability: ProviderCapability): boolean {
  switch (capability) {
    case "text":
      return typeof provider.generateText === "function";
    case "image":
      return typeof provider.generateImage === "function";
    case "speech":
      return typeof provider.generateSpeech === "function";
    case "transcription":
      return typeof provider.transcribe === "function";
    case "music":
      return typeof provider.generateMusic === "function";
    case "video":
      return typeof provider.generateVideo === "function";
  }
}

/** Safe status payload for the UI. Never includes secret values. */
export function providerStatus() {
  return providers.map((provider) => ({
    id: provider.info.id,
    label: provider.info.label,
    capabilities: provider.info.capabilities,
    description: provider.info.description,
    configured: provider.isConfigured(),
    missingConfig: provider.missingConfig(),
  }));
}

export function capabilityStatus(capability: ProviderCapability) {
  const usable = providersFor(capability).filter(
    (p) => p.isConfigured() && hasMethod(p, capability),
  );
  return {
    available: usable.length > 0,
    providers: usable.map((p) => p.info.id),
    missingConfig: providersFor(capability).flatMap((p) => p.missingConfig()),
  };
}

export const providerEnvSummary = {
  openai: Boolean(env.openai.apiKey),
  replicateMusic: Boolean(env.replicate.apiToken && env.replicate.musicModel),
  replicateVideo: Boolean(env.replicate.apiToken && env.replicate.videoModel),
  stability: Boolean(env.stability.apiKey),
};

export type { ProviderCapability, ProviderId };
