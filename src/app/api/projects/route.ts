import { NextResponse } from "next/server";
import { and, desc, eq, ilike } from "drizzle-orm";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { requireApiUser } from "@/lib/auth/session";
import { parseJson, toErrorResponse } from "@/lib/api";
import { createProjectSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const { user } = await requireApiUser();
    const url = new URL(request.url);
    const kind = url.searchParams.get("kind");
    const q = url.searchParams.get("q");
    const conditions = [eq(projects.userId, user.id)];
    if (kind) conditions.push(eq(projects.kind, kind));
    if (q) conditions.push(ilike(projects.title, `%${q.replace(/[%_]/g, "")}%`));
    const rows = await db.select().from(projects).where(and(...conditions)).orderBy(desc(projects.updatedAt)).limit(100);
    return NextResponse.json({ projects: rows });
  } catch (error) { return toErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireApiUser();
    const input = await parseJson(request, createProjectSchema);
    const [project] = await db.insert(projects).values({
      userId: user.id, title: input.title, description: input.description, kind: input.kind, settings: input.settings ?? {},
    }).returning();
    return NextResponse.json({ project }, { status: 201 });
  } catch (error) { return toErrorResponse(error); }
}
