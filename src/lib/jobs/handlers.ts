import path from "node:path";
import { promises as fs } from "node:fs";
import { db } from "@/lib/db";
import { assets, generationJobs, projects, usageRecords, automations, automationRuns, scheduledPublishes, socialAccounts } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { persistAsset } from "@/lib/assets";
import { JobError, completeJob, failJob, updateJobProgress, type JobKind } from "./queue";
import { resolveProviderForUser } from "@/lib/providers";
import { ProviderError } from "@/lib/providers/types";
import { readObject } from "@/lib/storage";
import { createWorkspace, cleanupWorkspace, renderTimeline, renderAnimation, exportClip, extractAudio, detectSilences, probeDuration, materializeAsset, resolutionFor, makeThumbnail } from "@/lib/media/ffmpeg";
import { uploadToYoutube } from "@/lib/youtube";

type Handler = (job: typeof generationJobs.$inferSelect) => Promise<void>;

async function recordUsage(userId: string, provider: string, operation: string, costCents: number, jobId: string) {
  await db.insert(usageRecords).values({ userId, provider, operation, units: 1, costCents, jobId }).catch(() => undefined);
}

async function loadSourceImage(assetId: string, userId: string) {
  const [asset] = await db.select().from(assets).where(and(eq(assets.id, assetId), eq(assets.userId, userId))).limit(1);
  if (!asset) throw new JobError("Source image not found.", "asset_not_found");
  const data = await readObject(asset.storageKey);
  return { data, mimeType: asset.mimeType };
}

const handlers: Partial<Record<JobKind, Handler>> = {
  async text(job) {
    const input = job.input as { prompt?: string; system?: string; maxTokens?: number; jsonMode?: boolean };
    if (!input.prompt) throw new JobError("Prompt is required.", "invalid_input");
    const provider = await resolveProviderForUser(job.userId, "text", job.provider ?? undefined);
    await updateJobProgress(job.id, 10);
    const result = await provider.generateText!(
      { prompt: input.prompt, system: input.system, maxTokens: input.maxTokens, jsonMode: input.jsonMode },
      { onProgress: (p) => updateJobProgress(job.id, p) },
    );
    await recordUsage(job.userId, provider.info.id, "text", result.costCents ?? 1, job.id);
    await completeJob(job.id, { text: result.text, usage: result.usage, provider: provider.info.id });
  },

  async image(job) {
    const input = job.input as { prompt?: string; aspectRatio?: string; count?: number; negativePrompt?: string; style?: string; sourceAssetId?: string };
    if (!input.prompt) throw new JobError("Prompt is required.", "invalid_input");
    const provider = await resolveProviderForUser(job.userId, "image", job.provider ?? undefined);
    await updateJobProgress(job.id, 5);
    const sourceImage = input.sourceAssetId ? await loadSourceImage(input.sourceAssetId, job.userId) : undefined;
    const result = await provider.generateImage!(
      { prompt: input.prompt, aspectRatio: input.aspectRatio ?? "1:1", count: input.count ?? 1, negativePrompt: input.negativePrompt, style: input.style, sourceImage },
      { onProgress: (p) => updateJobProgress(job.id, p) },
    );
    const saved: string[] = [];
    for (let i = 0; i < result.images.length; i++) {
      const img = result.images[i]!;
      const asset = await persistAsset({
        userId: job.userId, projectId: job.projectId, name: `image-${Date.now()}-${i + 1}.${img.mimeType.split("/")[1] ?? "png"}`,
        mimeType: img.mimeType, data: img.data, source: "generated", provider: provider.info.id,
        kind: "image", metadata: { prompt: input.prompt, aspectRatio: input.aspectRatio },
      });
      saved.push(asset.id);
    }
    await recordUsage(job.userId, provider.info.id, "image", result.costCents ?? saved.length * 5, job.id);
    await completeJob(job.id, { assetIds: saved, provider: provider.info.id }, saved[0] ?? null);
  },

  async speech(job) {
    const input = job.input as { text?: string; voice?: string; format?: "mp3" | "wav" | "opus" };
    if (!input.text) throw new JobError("Text is required.", "invalid_input");
    const provider = await resolveProviderForUser(job.userId, "speech", job.provider ?? undefined);
    await updateJobProgress(job.id, 10);
    const result = await provider.generateSpeech!(
      { text: input.text, voice: input.voice, format: input.format },
      { onProgress: (p) => updateJobProgress(job.id, p) },
    );
    const ext = result.mimeType.includes("wav") ? "wav" : result.mimeType.includes("ogg") ? "ogg" : "mp3";
    const asset = await persistAsset({
      userId: job.userId, projectId: job.projectId, name: `speech-${Date.now()}.${ext}`,
      mimeType: result.mimeType, data: result.audio, source: "generated", provider: provider.info.id, kind: "audio",
      metadata: { voice: input.voice },
    });
    await recordUsage(job.userId, provider.info.id, "speech", result.costCents ?? 2, job.id);
    await completeJob(job.id, { assetId: asset.id, provider: provider.info.id }, asset.id);
  },

  async music(job) {
    const input = job.input as { prompt?: string; lyrics?: string; instrumental?: boolean; durationSeconds?: number; style?: string; mood?: string };
    if (!input.prompt) throw new JobError("Prompt is required.", "invalid_input");
    const provider = await resolveProviderForUser(job.userId, "music", job.provider ?? undefined);
    await updateJobProgress(job.id, 5);
    const result = await provider.generateMusic!(
      { prompt: input.prompt, lyrics: input.lyrics, instrumental: input.instrumental ?? false, durationSeconds: input.durationSeconds ?? 30, style: input.style, mood: input.mood },
      { onProgress: (p) => updateJobProgress(job.id, p) },
    );
    const ext = result.mimeType.includes("wav") ? "wav" : result.mimeType.includes("mp4") ? "m4a" : "mp3";
    const asset = await persistAsset({
      userId: job.userId, projectId: job.projectId, name: `music-${Date.now()}.${ext}`,
      mimeType: result.mimeType, data: result.audio, source: "generated", provider: provider.info.id, kind: "audio",
      metadata: { prompt: input.prompt, durationSeconds: input.durationSeconds, style: input.style, mood: input.mood },
    });
    await recordUsage(job.userId, provider.info.id, "music", result.costCents ?? 20, job.id);
    await completeJob(job.id, { assetId: asset.id, provider: provider.info.id }, asset.id);
  },

  async video(job) {
    const input = job.input as { prompt?: string; aspectRatio?: string; durationSeconds?: number; resolution?: string; sourceAssetId?: string };
    if (!input.prompt) throw new JobError("Prompt is required.", "invalid_input");
    const provider = await resolveProviderForUser(job.userId, "video", job.provider ?? undefined);
    await updateJobProgress(job.id, 5);
    const sourceImage = input.sourceAssetId ? await loadSourceImage(input.sourceAssetId, job.userId) : undefined;
    const result = await provider.generateVideo!(
      { prompt: input.prompt, aspectRatio: input.aspectRatio ?? "16:9", durationSeconds: input.durationSeconds ?? 8, resolution: input.resolution, sourceImage },
      { onProgress: (p) => updateJobProgress(job.id, p) },
    );
    const asset = await persistAsset({
      userId: job.userId, projectId: job.projectId, name: `video-${Date.now()}.mp4`,
      mimeType: result.mimeType.startsWith("video/") ? result.mimeType : "video/mp4", data: result.video, source: "generated", provider: provider.info.id, kind: "video",
      metadata: { prompt: input.prompt, aspectRatio: input.aspectRatio, durationSeconds: input.durationSeconds },
    });
    await recordUsage(job.userId, provider.info.id, "video", result.costCents ?? 80, job.id);
    await completeJob(job.id, { assetId: asset.id, provider: provider.info.id }, asset.id);
  },

  async transcription(job) {
    const input = job.input as { assetId?: string; language?: string };
    if (!input.assetId) throw new JobError("assetId is required.", "invalid_input");
    const [asset] = await db.select().from(assets).where(and(eq(assets.id, input.assetId), eq(assets.userId, job.userId))).limit(1);
    if (!asset) throw new JobError("Source asset not found.", "asset_not_found");
    const provider = await resolveProviderForUser(job.userId, "transcription", job.provider ?? undefined);
    await updateJobProgress(job.id, 10);
    const data = await readObject(asset.storageKey);
    const result = await provider.transcribe!(
      { audio: data, mimeType: asset.mimeType, filename: asset.name, language: input.language },
      { onProgress: (p) => updateJobProgress(job.id, p) },
    );
    await recordUsage(job.userId, provider.info.id, "transcription", result.costCents ?? 2, job.id);
    await completeJob(job.id, { text: result.text, segments: result.segments, language: result.language, provider: provider.info.id });
  },

  async render_edit(job) {
    const input = job.input as { timeline?: any; aspectRatio?: string; quality?: "480p" | "720p" | "1080p" };
    const timeline = input.timeline;
    if (!timeline?.clips?.length) throw new JobError("Timeline has no clips.", "invalid_input");
    const workspace = await createWorkspace();
    try {
      const { width, height } = resolutionFor(input.aspectRatio ?? "16:9", input.quality ?? "720p");
      const clips = [];
      for (const clip of timeline.clips) {
        const [asset] = await db.select().from(assets).where(and(eq(assets.id, clip.assetId), eq(assets.userId, job.userId))).limit(1);
        if (!asset) throw new JobError(`Clip asset ${clip.assetId} not found.`, "asset_not_found");
        const file = await materializeAsset(asset, workspace, `clip-${clips.length}`);
        clips.push({ path: file, kind: asset.kind === "image" ? "image" : "video", start: Number(clip.start ?? 0), end: Number(clip.end ?? 5), transition: clip.transition ?? "none" });
      }
      const audio = [];
      for (const track of timeline.audio ?? []) {
        const [asset] = await db.select().from(assets).where(and(eq(assets.id, track.assetId), eq(assets.userId, job.userId))).limit(1);
        if (!asset) continue;
        audio.push({ path: await materializeAsset(asset, workspace, `audio-${audio.length}`), volume: Number(track.volume ?? 1), start: Number(track.start ?? 0) });
      }
      const outPath = path.join(workspace, "export.mp4");
      await updateJobProgress(job.id, 10);
      const { durationSeconds } = await renderTimeline({
        clips: clips as any, overlays: timeline.overlays ?? [], audio, width, height, outPath, workspace,
        onProgress: (p) => updateJobProgress(job.id, 10 + Math.round(p * 0.8)),
      });
      const data = await fs.readFile(outPath);
      const asset = await persistAsset({ userId: job.userId, projectId: job.projectId, name: `export-${Date.now()}.mp4`, mimeType: "video/mp4", data, source: "render", kind: "video", metadata: { durationSeconds, aspectRatio: input.aspectRatio } });
      await completeJob(job.id, { assetId: asset.id, durationSeconds }, asset.id);
    } finally {
      await cleanupWorkspace(workspace);
    }
  },

  async render_animation(job) {
    const input = job.input as { scenes?: any[]; aspectRatio?: string };
    const scenes = input.scenes ?? [];
    if (!scenes.length) throw new JobError("No scenes to render.", "invalid_input");
    const workspace = await createWorkspace();
    try {
      const { width, height } = resolutionFor(input.aspectRatio ?? "16:9", "720p");
      const prepared = [];
      for (let i = 0; i < scenes.length; i++) {
        const scene = scenes[i];
        let imagePath: string | undefined;
        let audioPath: string | undefined;
        if (scene.imageAssetId) {
          const [asset] = await db.select().from(assets).where(and(eq(assets.id, scene.imageAssetId), eq(assets.userId, job.userId))).limit(1);
          if (asset) imagePath = await materializeAsset(asset, workspace, `scene-img-${i}`);
        }
        if (scene.audioAssetId) {
          const [asset] = await db.select().from(assets).where(and(eq(assets.id, scene.audioAssetId), eq(assets.userId, job.userId))).limit(1);
          if (asset) audioPath = await materializeAsset(asset, workspace, `scene-aud-${i}`);
        }
        prepared.push({ imagePath, audioPath, text: scene.narration ?? scene.text, duration: Number(scene.duration ?? 4), motion: scene.motion ?? "zoom-in" });
      }
      const outPath = path.join(workspace, "animation.mp4");
      await updateJobProgress(job.id, 10);
      const { durationSeconds } = await renderAnimation({
        scenes: prepared as any, width, height, outPath, workspace,
        onProgress: (p) => updateJobProgress(job.id, 10 + Math.round(p * 0.8)),
      });
      const data = await fs.readFile(outPath);
      const asset = await persistAsset({ userId: job.userId, projectId: job.projectId, name: `animation-${Date.now()}.mp4`, mimeType: "video/mp4", data, source: "render", kind: "video", metadata: { durationSeconds } });
      await completeJob(job.id, { assetId: asset.id, durationSeconds }, asset.id);
    } finally {
      await cleanupWorkspace(workspace);
    }
  },

  async export_clip(job) {
    const input = job.input as { assetId?: string; start?: number; end?: number; aspectRatio?: string };
    if (!input.assetId) throw new JobError("assetId is required.", "invalid_input");
    const [asset] = await db.select().from(assets).where(and(eq(assets.id, input.assetId), eq(assets.userId, job.userId))).limit(1);
    if (!asset) throw new JobError("Source asset not found.", "asset_not_found");
    const workspace = await createWorkspace();
    try {
      const source = await materializeAsset(asset, workspace, "source");
      const { width, height } = resolutionFor(input.aspectRatio ?? "16:9", "720p");
      const outPath = path.join(workspace, "clip.mp4");
      const { durationSeconds } = await exportClip({
        inputPath: source, start: Number(input.start ?? 0), end: Number(input.end ?? 10), width, height, outPath,
        onProgress: (p) => updateJobProgress(job.id, p),
      });
      const data = await fs.readFile(outPath);
      const saved = await persistAsset({ userId: job.userId, projectId: job.projectId, name: `clip-${Date.now()}.mp4`, mimeType: "video/mp4", data, source: "render", kind: "video", metadata: { start: input.start, end: input.end, durationSeconds } });
      await completeJob(job.id, { assetId: saved.id, durationSeconds }, saved.id);
    } finally {
      await cleanupWorkspace(workspace);
    }
  },

  async analyze_media(job) {
    const input = job.input as { assetId?: string };
    if (!input.assetId) throw new JobError("assetId is required.", "invalid_input");
    const [asset] = await db.select().from(assets).where(and(eq(assets.id, input.assetId), eq(assets.userId, job.userId))).limit(1);
    if (!asset) throw new JobError("Source asset not found.", "asset_not_found");
    const workspace = await createWorkspace();
    try {
      const source = await materializeAsset(asset, workspace, "source");
      await updateJobProgress(job.id, 10);
      const duration = await probeDuration(source).catch(() => 0);
      await updateJobProgress(job.id, 30);
      const silences = await detectSilences(source).catch(() => []);
      // Build simple clip suggestions from gaps between silences.
      const suggestions: { start: number; end: number; title: string; reason: string }[] = [];
      let cursor = 0;
      const maxDur = duration || 300;
      const bounds = [...silences.map((s) => ({ ...s })), { start: maxDur, end: maxDur }].sort((a, b) => a.start - b.start);
      for (const silence of bounds) {
        const segEnd = Math.min(silence.start, maxDur);
        const segDur = segEnd - cursor;
        if (segDur >= 8) {
          const end = Math.min(cursor + Math.min(segDur, 45), maxDur);
          suggestions.push({ start: Number(cursor.toFixed(2)), end: Number(end.toFixed(2)), title: `Clip ${suggestions.length + 1}`, reason: "Speech/activity segment between silences" });
        }
        cursor = Math.max(cursor, silence.end);
        if (suggestions.length >= 8) break;
      }
      if (suggestions.length === 0 && maxDur > 0) {
        for (let s = 0; s < maxDur && suggestions.length < 6; s += 30) {
          suggestions.push({ start: s, end: Math.min(s + 20, maxDur), title: `Clip ${suggestions.length + 1}`, reason: "Time-based segment (silence detection unavailable or no clear pauses)" });
        }
      }
      await completeJob(job.id, { duration, silences, suggestions, note: "Suggestions are based on audio silence detection. Review and adjust boundaries before exporting." });
    } finally {
      await cleanupWorkspace(workspace);
    }
  },

  async automation_run(job) {
    const input = job.input as { automationId?: string; runId?: string };
    if (!input.automationId || !input.runId) throw new JobError("automationId and runId required.", "invalid_input");
    const [automation] = await db.select().from(automations).where(eq(automations.id, input.automationId)).limit(1);
    if (!automation) throw new JobError("Automation not found.", "not_found");
    await db.update(automationRuns).set({ status: "running", startedAt: new Date() }).where(eq(automationRuns.id, input.runId));
    try {
      // Create a simple script via text provider and a placeholder project record.
      const textProvider = await resolveProviderForUser(job.userId, "text");
      await updateJobProgress(job.id, 15);
      const script = await textProvider.generateText!({
        prompt: `Create a short ${automation.category} video script. Instructions: ${automation.instructions}. Topics: ${automation.topics ?? ""}. Language: ${automation.language}. Style: ${automation.style}. Return a concise script with scene headings.`,
        maxTokens: 1200,
      });
      const [project] = await db.insert(projects).values({
        userId: automation.userId, title: `${automation.name} — ${new Date().toLocaleDateString()}`,
        description: `Automation run for ${automation.name}`, kind: "video",
        settings: { script: script.text, automationId: automation.id, style: automation.style, aspectRatio: automation.aspectRatio },
      }).returning();
      await updateJobProgress(job.id, 80);
      const status = automation.requireApproval ? "awaiting_approval" : "succeeded";
      await db.update(automationRuns).set({ status, projectId: project?.id, finishedAt: new Date(), output: { script: script.text, projectId: project?.id } }).where(eq(automationRuns.id, input.runId));
      await completeJob(job.id, { projectId: project?.id, script: script.text, requiresApproval: automation.requireApproval });
    } catch (err) {
      await db.update(automationRuns).set({ status: "failed", error: err instanceof Error ? err.message : "Failed", finishedAt: new Date() }).where(eq(automationRuns.id, input.runId));
      throw err;
    }
  },

  async publish_youtube(job) {
    const input = job.input as { socialAccountId?: string; assetId?: string; title?: string; description?: string; privacy?: "private" | "unlisted" | "public"; publishId?: string };
    if (!input.socialAccountId || !input.assetId || !input.title) throw new JobError("Missing publish parameters.", "invalid_input");
    const [account] = await db.select().from(socialAccounts).where(and(eq(socialAccounts.id, input.socialAccountId), eq(socialAccounts.userId, job.userId))).limit(1);
    if (!account) throw new JobError("Connected channel not found.", "not_found");
    const [asset] = await db.select().from(assets).where(and(eq(assets.id, input.assetId), eq(assets.userId, job.userId))).limit(1);
    if (!asset) throw new JobError("Video asset not found.", "asset_not_found");
    if (input.publishId) await db.update(scheduledPublishes).set({ status: "uploading", updatedAt: new Date() }).where(eq(scheduledPublishes.id, input.publishId));
    await updateJobProgress(job.id, 5);
    const result = await uploadToYoutube({
      account, storageKey: asset.storageKey, title: input.title, description: input.description ?? "", privacy: input.privacy ?? "private",
      onProgress: (p) => updateJobProgress(job.id, p),
    });
    if (input.publishId) {
      await db.update(scheduledPublishes).set({ status: "published", providerVideoId: result.videoId, updatedAt: new Date() }).where(eq(scheduledPublishes.id, input.publishId));
    }
    await completeJob(job.id, { videoId: result.videoId, provider: "youtube" });
  },
};

export async function processJob(job: typeof generationJobs.$inferSelect): Promise<void> {
  const handler = handlers[job.kind as JobKind];
  if (!handler) {
    await failJob(job, new JobError(`No handler for job kind "${job.kind}".`, "unsupported_kind"));
    return;
  }
  try {
    await handler(job);
  } catch (error) {
    await failJob(job, error);
  }
}
