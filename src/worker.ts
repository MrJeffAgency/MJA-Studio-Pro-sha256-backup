import { randomUUID } from "node:crypto";
import { claimJob, releaseStaleJobs } from "@/lib/jobs/queue";
import { processJob } from "@/lib/jobs/handlers";
import { runMigrations } from "@/lib/db/migrate";
import { seed } from "@/lib/db/seed";
import { db } from "@/lib/db";
import { automations, automationRuns, generationJobs, scheduledPublishes } from "@/lib/db/schema";
import { and, eq, lte } from "drizzle-orm";
import { env } from "@/lib/env";

const workerId = `worker-${randomUUID().slice(0, 8)}`;
let running = true;

async function pollJobs() {
  const concurrency = env.worker.concurrency;
  const slots: Promise<void>[] = [];
  for (let i = 0; i < concurrency; i++) {
    slots.push((async () => {
      const job = await claimJob(workerId);
      if (job) await processJob(job);
    })());
  }
  await Promise.allSettled(slots);
}

async function tickAutomations() {
  const due = await db.select().from(automations).where(and(eq(automations.status, "active"), lte(automations.nextRunAt, new Date()))).limit(10);
  for (const automation of due) {
    const scheduledFor = automation.nextRunAt ?? new Date();
    const next = new Date(scheduledFor.getTime() + automation.intervalMinutes * 60_000);
    // Advance schedule first to avoid duplicates on crash loops.
    await db.update(automations).set({ nextRunAt: next, lastRunAt: new Date(), updatedAt: new Date() }).where(eq(automations.id, automation.id));
    try {
      const [run] = await db.insert(automationRuns).values({
        automationId: automation.id, userId: automation.userId, status: "queued", scheduledFor,
      }).onConflictDoNothing().returning();
      if (!run) continue;
      const [job] = await db.insert(generationJobs).values({
        userId: automation.userId, kind: "automation_run", status: "queued",
        input: { automationId: automation.id, runId: run.id },
        idempotencyKey: `automation:${automation.id}:${scheduledFor.toISOString()}`,
        maxAttempts: 2,
      }).onConflictDoNothing().returning();
      if (job) await db.update(automationRuns).set({ jobId: job.id }).where(eq(automationRuns.id, run.id));
    } catch (e) {
      console.error("[worker] automation tick error", e);
    }
  }
}

async function tickPublishes() {
  const due = await db.select().from(scheduledPublishes).where(and(eq(scheduledPublishes.status, "scheduled"), lte(scheduledPublishes.scheduledFor, new Date()))).limit(10);
  for (const pub of due) {
    const idempotencyKey = `publish:${pub.id}`;
    const [existing] = await db.select({ id: generationJobs.id }).from(generationJobs).where(eq(generationJobs.idempotencyKey, idempotencyKey)).limit(1);
    if (existing) continue;
    await db.insert(generationJobs).values({
      userId: pub.userId, projectId: pub.projectId, kind: "publish_youtube", status: "queued",
      input: { socialAccountId: pub.socialAccountId, assetId: pub.assetId, title: pub.title, description: pub.description ?? "", privacy: pub.privacy, publishId: pub.id },
      idempotencyKey, maxAttempts: 3,
    }).onConflictDoNothing();
  }
}

async function main() {
  console.log(`[worker] starting ${workerId}`);
  await runMigrations();
  await seed();
  await releaseStaleJobs().catch(() => undefined);

  while (running) {
    try {
      await tickAutomations();
      await tickPublishes();
      await pollJobs();
    } catch (e) {
      console.error("[worker] loop error", e);
    }
    await new Promise((r) => setTimeout(r, env.worker.pollMs));
  }
}

process.on("SIGINT", () => { running = false; });
process.on("SIGTERM", () => { running = false; });

main().catch((e) => { console.error(e); process.exit(1); });
