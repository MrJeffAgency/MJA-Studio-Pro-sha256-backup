import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, pool } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createUser } from "@/lib/auth/users";
import { getCreditBalance } from "@/lib/credits";
import { cancelJob, enqueueJob } from "@/lib/jobs/queue";

const createdUserIds: string[] = [];

async function makeUser(label: string) {
  const email = `test+${label}+${Date.now()}@example.com`;
  const user = await createUser({ email, password: "Password123!", name: `Test ${label}` });
  createdUserIds.push(user.id);
  return user;
}

afterAll(async () => {
  for (const id of createdUserIds) {
    await db.delete(users).where(eq(users.id, id)).catch(() => undefined);
  }
  await pool.end().catch(() => undefined);
});

describe("jobs db (free mode)", () => {
  it("enqueues job and is idempotent by key without charging credits", async () => {
    const user = await makeUser("idem");
    const before = await getCreditBalance(user.id);
    const key = `test-idem-${Date.now()}`;
    const j1 = await enqueueJob({
      userId: user.id,
      kind: "text",
      input: { prompt: "hello" },
      creditsCost: 1,
      idempotencyKey: key,
    });
    const j2 = await enqueueJob({
      userId: user.id,
      kind: "text",
      input: { prompt: "hello" },
      creditsCost: 1,
      idempotencyKey: key,
    });
    expect(j2.id).toBe(j1.id);
    expect(await getCreditBalance(user.id)).toBe(before);
  });

  it("canceling queued job does not change credits in free mode", async () => {
    const user = await makeUser("cancel");
    const before = await getCreditBalance(user.id);
    const job = await enqueueJob({
      userId: user.id,
      kind: "image",
      input: { prompt: "img" },
      creditsCost: 3,
    });
    expect(await getCreditBalance(user.id)).toBe(before);
    const canceled = await cancelJob(user.id, job.id);
    expect(canceled.status).toBe("canceled");
    expect(await getCreditBalance(user.id)).toBe(before);
  });
});
