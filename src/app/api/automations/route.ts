import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { automations } from "@/lib/db/schema";
import { requireApiUser } from "@/lib/auth/session";
import { parseJson, toErrorResponse } from "@/lib/api";
import { z } from "zod";

const schema = z.object({
  name: z.string().min(1).max(120),
  category: z.string().min(1).max(60),
  instructions: z.string().min(1).max(4000),
  topics: z.string().max(1000).optional(),
  style: z.string().max(120).optional(),
  voice: z.string().max(60).optional(),
  language: z.string().max(60).optional(),
  aspectRatio: z.string().max(10).optional(),
  intervalMinutes: z.number().int().min(15).max(43200).default(1440),
  requireApproval: z.boolean().default(true),
  autoPublish: z.boolean().default(false),
});

export async function GET() {
  try {
    const { user } = await requireApiUser();
    const rows = await db.select().from(automations).where(eq(automations.userId, user.id)).orderBy(desc(automations.createdAt));
    return NextResponse.json({ automations: rows });
  } catch (error) { return toErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireApiUser();
    const input = await parseJson(request, schema);
    const nextRunAt = new Date(Date.now() + input.intervalMinutes * 60_000);
    const [row] = await db.insert(automations).values({ userId: user.id, ...input, nextRunAt }).returning();
    return NextResponse.json({ automation: row }, { status: 201 });
  } catch (error) { return toErrorResponse(error); }
}
