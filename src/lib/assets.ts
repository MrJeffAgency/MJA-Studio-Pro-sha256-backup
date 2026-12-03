import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { assets, projects, type Asset } from "@/lib/db/schema";
import {
  assetKindForMime,
  extensionForMime,
  saveObject,
  signMediaUrl,
} from "@/lib/storage";
import { ApiError } from "@/lib/api";

export interface PersistAssetInput {
  userId: string;
  projectId?: string | null;
  name: string;
  mimeType: string;
  data: Buffer;
  source?: "upload" | "generated" | "render";
  provider?: string | null;
  kind?: "image" | "audio" | "video" | "text" | "document" | "other";
  metadata?: Record<string, unknown>;
}

export async function persistAsset(input: PersistAssetInput): Promise<Asset> {
  if (input.projectId) {
    const [project] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, input.projectId))
      .limit(1);
    if (!project) throw new ApiError(404, "Project not found.");
  }

  const id = randomUUID();
  const ext = extensionForMime(input.mimeType);
  const storageKey = `${input.userId}/${id}.${ext}`;
  const stored = await saveObject(storageKey, input.data);

  const [asset] = await db
    .insert(assets)
    .values({
      id,
      userId: input.userId,
      projectId: input.projectId ?? null,
      kind: input.kind ?? assetKindForMime(input.mimeType),
      name: input.name.slice(0, 200),
      mimeType: input.mimeType,
      size: input.data.byteLength,
      storageKey,
      source: input.source ?? "upload",
      provider: input.provider ?? null,
      metadata: {
        ...(input.metadata ?? {}),
        storage: stored.storage,
        ...(stored.fallbackReason ? { storageFallbackReason: stored.fallbackReason } : {}),
      },
    })
    .returning();

  if (!asset) throw new ApiError(500, "Could not store asset.");
  return asset;
}

export function assetWithUrl(asset: Asset) {
  return {
    ...asset,
    url: signMediaUrl(asset.storageKey),
    downloadUrl: signMediaUrl(asset.storageKey),
  };
}

export function serializeAsset(asset: Asset) {
  return {
    id: asset.id,
    name: asset.name,
    kind: asset.kind,
    mimeType: asset.mimeType,
    size: asset.size,
    projectId: asset.projectId,
    source: asset.source,
    provider: asset.provider,
    metadata: asset.metadata,
    createdAt: asset.createdAt,
    url: signMediaUrl(asset.storageKey),
  };
}
