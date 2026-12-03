import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects, assets, generationJobs, automations } from "@/lib/db/schema";
import { requireApiUser } from "@/lib/auth/session";
import { toErrorResponse } from "@/lib/api";
import { eq } from "drizzle-orm";

export async function GET() {
  try {
    const { user } = await requireApiUser();
    const [p, a, j, au] = await Promise.all([
      db.select().from(projects).where(eq(projects.userId, user.id)),
      db.select({ id: assets.id, name: assets.name, kind: assets.kind, mimeType: assets.mimeType, size: assets.size, createdAt: assets.createdAt }).from(assets).where(eq(assets.userId, user.id)),
      db.select().from(generationJobs).where(eq(generationJobs.userId, user.id)),
      db.select().from(automations).where(eq(automations.userId, user.id)),
    ]);
    return new NextResponse(JSON.stringify({ user: { id: user.id, email: user.email, name: user.name }, projects: p, assets: a, jobs: j, automations: au }, null, 2), {
      headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="mja-studio-export.json"' },
    });
  } catch (error) { return toErrorResponse(error); }
}
