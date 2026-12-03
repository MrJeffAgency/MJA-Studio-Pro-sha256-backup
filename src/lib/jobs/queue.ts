import { and, desc, eq, lte, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { generationJobs, type GenerationJob } from "@/lib/db/schema";
import { ApiError } from "@/lib/api";
import { ProviderError } from "@/lib/providers/types";

export class JobError extends Error {
  code: string;
  retryable: boolean;

  constructor(message: string, code = "job_failed", retryable = false) {
    super(message);
    this.code = code;
    this.retryable = retryable;
  }
}

export type JobKind =
  | "text"
  | "image"
  | "music"
  | "video"
  | "speech"
  | "transcription"
  | "render_edit"
  | "render_animation"
  | "export_clip"
  | "analyze_media"
  | "automation_run"
  | "publish_youtube";

const KIND_LABELS: Record<string, string> = {
  text: "Text generation",
  image: "Image generation",
  music: "Music generation",
  video: "Video generation",
  speech: "Voice generation",
  transcription: "Transcription",
  render_edit: "Video export",
  render_animation: "Animation render",
  export_clip: "Clip export",
  analyze_media: "Media analysis",
  automation_run: "Automation run",
  publish_youtube: "YouTube upload",
};

export function jobKindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? kind;
}

export interface EnqueueJobInput {
  userId: string;
  projectId?: string | null;
  kind: JobKind;
  input: Record<string, unknown>;
  provider?: string | null;
  creditsCost?: number;
  maxAttempts?: number;
  idempotencyKey?: string;
  runAt?: Date;
}

/**
 * Create a job and charge credits up front. Charges are refunded if the job
 * ultimately fails. Idempotency keys prevent duplicate work (and duplicate
 * charges) from retries or repeated scheduler ticks.
 */
export async function enqueueJob(input: EnqueueJobInput): Promise<GenerationJob> {
  if (input.idempotencyKey) {
    const [existing] = await db
      .select()
      .from(generationJobs)
      .where(eq(generationJobs.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing) return existing;
  }

  // Credit gating removed: platform is free to users.
  const cost = 0;
  const jobId = randomUUID();

  try {
    const [job] = await db
      .insert(generationJobs)
      .values({
        id: jobId,
        userId: input.userId,
        projectId: input.projectId ?? null,
        kind: input.kind,
        provider: input.provider ?? null,
        input: input.input,
        creditsCost: cost,
        maxAttempts: input.maxAttempts ?? 2,
        idempotencyKey: input.idempotencyKey,
        runAt: input.runAt ?? new Date(),
      })
      .returning();
    if (!job) throw new Error("insert returned no row");
    return job;
  } catch (error) {
    // A concurrent insert may have won the idempotency race.
    if (input.idempotencyKey) {
      const [existing] = await db
        .select()
        .from(generationJobs)
        .where(eq(generationJobs.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (existing) return existing;
    }
    throw error;
  }
}

export async function listJobs(userId: string, limit = 25): Promise<GenerationJob[]> {
  return db
    .select()
    .from(generationJobs)
    .where(eq(generationJobs.userId, userId))
    .orderBy(desc(generationJobs.createdAt))
    .limit(Math.min(limit, 100));
}

export async function getJob(userId: string, jobId: string): Promise<GenerationJob> {
  const [job] = await db
    .select()
    .from(generationJobs)
    .where(and(eq(generationJobs.id, jobId), eq(generationJobs.userId, userId)))
    .limit(1);
  if (!job) throw new ApiError(404, "Job not found.");
  return job;
}

export async function cancelJob(userId: string, jobId: string): Promise<GenerationJob> {
  const [job] = await db
    .update(generationJobs)
    .set({ status: "canceled", finishedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(generationJobs.id, jobId),
        eq(generationJobs.userId, userId),
        sql`${generationJobs.status} in ('queued','running')`,
      ),
    )
    .returning();
  if (!job) throw new ApiError(409, "This job cannot be canceled.");
  return job;
}

/* ------------------------------ Worker API ------------------------------ */

export async function claimJob(workerId: string): Promise<GenerationJob | null> {
  return db.transaction(async (tx) => {
    const [next] = await tx
      .select()
      .from(generationJobs)
      .where(
        and(
          eq(generationJobs.status, "queued"),
          lte(generationJobs.runAt, new Date()),
        ),
      )
      .orderBy(generationJobs.runAt)
      .limit(1)
      .for("update", { skipLocked: true });

    if (!next) return null;

    const [claimed] = await tx
      .update(generationJobs)
      .set({
        status: "running",
        lockedBy: workerId,
        lockedAt: new Date(),
        attempts: next.attempts + 1,
        startedAt: next.startedAt ?? new Date(),
        progress: 2,
        updatedAt: new Date(),
      })
      .where(eq(generationJobs.id, next.id))
      .returning();
    return claimed ?? null;
  });
}

export async function updateJobProgress(
  jobId: string,
  progress: number,
  output?: Record<string, unknown>,
): Promise<void> {
  await db
    .update(generationJobs)
    .set({
      progress: Math.max(0, Math.min(99, Math.round(progress))),
      ...(output ? { output } : {}),
      lockedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(generationJobs.id, jobId), eq(generationJobs.status, "running")));
}

export async function completeJob(
  jobId: string,
  output: Record<string, unknown>,
  resultAssetId?: string | null,
): Promise<void> {
  await db
    .update(generationJobs)
    .set({
      status: "succeeded",
      progress: 100,
      output,
      resultAssetId: resultAssetId ?? null,
      finishedAt: new Date(),
      lockedBy: null,
      lockedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(generationJobs.id, jobId));
}

export async function failJob(job: GenerationJob, error: unknown): Promise<void> {
  const isProvider = error instanceof ProviderError;
  const isJob = error instanceof JobError;
  const retryable = isProvider ? error.retryable : isJob ? error.retryable : false;

  let message = "The job failed.";
  let code = "job_failed";
  if (isProvider) {
    message = error.message;
    code = `provider_${error.code}`;
  } else if (isJob) {
    message = error.message;
    code = error.code;
  } else if (error instanceof Error) {
    message = error.message;
  }

  // Only expose known-safe messages. Unexpected internal errors are generic.
  if (!isProvider && !isJob && !(error instanceof ApiError)) {
    message = "The job failed due to an internal error. Try again or contact support.";
  }

  const [fresh] = await db
    .select()
    .from(generationJobs)
    .where(eq(generationJobs.id, job.id))
    .limit(1);
  if (!fresh || fresh.status !== "running") return;

  if (retryable && fresh.attempts < fresh.maxAttempts) {
    const delayMs = Math.min(60_000, 5000 * 2 ** fresh.attempts);
    await db
      .update(generationJobs)
      .set({
        status: "queued",
        progress: 0,
        error: message,
        errorCode: code,
        runAt: new Date(Date.now() + delayMs),
        lockedBy: null,
        lockedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(generationJobs.id, fresh.id));
    return;
  }

  await db
    .update(generationJobs)
    .set({
      status: "failed",
      error: message,
      errorCode: code,
      finishedAt: new Date(),
      lockedBy: null,
      lockedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(generationJobs.id, fresh.id));

}

export async function releaseStaleJobs(olderThanMs = 20 * 60 * 1000): Promise<number> {
  const cutoff = new Date(Date.now() - olderThanMs);
  const rows = await db
    .update(generationJobs)
    .set({
      status: "queued",
      lockedBy: null,
      lockedAt: null,
      runAt: new Date(),
      error: "Recovered after an interrupted worker.",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(generationJobs.status, "running"),
        lte(generationJobs.lockedAt, cutoff),
      ),
    )
    .returning({ id: generationJobs.id });
  return rows.length;
}

export async function pruneFinishedJobs(days = 60): Promise<void> {
  await db.execute(
    sql`delete from generation_jobs where status in ('succeeded','failed','canceled') and finished_at < now() - make_interval(days => ${days})`,
  );
}
