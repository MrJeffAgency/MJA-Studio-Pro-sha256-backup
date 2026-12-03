import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { projects, projectVersions } from "@/lib/db/schema";
import { requireApiUser } from "@/lib/auth/session";
import { parseJson, toErrorResponse, ApiError } from "@/lib/api";
import { updateProjectSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, ctx: Ctx) {
  try {
    const { user } = await requireApiUser();
    const { id } = await ctx.params;
    const [project] = await db.select().from(projects).where(and(eq(projects.id, id), eq(projects.userId, user.id))).limit(1);
    if (!project) throw new ApiError(404, "Project not found.");
    return NextResponse.json({ project });
  } catch (error) { return toErrorResponse(error); }
}

export async function PATCH(request: Request, ctx: Ctx) {
  try {
    const { user } = await requireApiUser();
    const { id } = await ctx.params;
    const input = await parseJson(request, updateProjectSchema);
    const [existing] = await db.select().from(projects).where(and(eq(projects.id, id), eq(projects.userId, user.id))).limit(1);
    if (!existing) throw new ApiError(404, "Project not found.");
    const [project] = await db.update(projects).set({ ...input, updatedAt: new Date() }).where(eq(projects.id, id)).returning();
    // Save a lightweight version snapshot when settings change.
    if (input.settings) {
      await db.insert(projectVersions).values({ projectId: id, userId: user.id, label: "Auto-save", snapshot: { settings: input.settings, title: project?.title } }).catch(() => undefined);
    }
    return NextResponse.json({ project });
  } catch (error) { return toErrorResponse(error); }
}

export async function DELETE(_: Request, ctx: Ctx) {
  try {
    const { user } = await requireApiUser();
    const { id } = await ctx.params;
    const [deleted] = await db.delete(projects).where(and(eq(projects.id, id), eq(projects.userId, user.id))).returning({ id: projects.id });
    if (!deleted) throw new ApiError(404, "Project not found.");
    return NextResponse.json({ ok: true });
  } catch (error) { return toErrorResponse(error); }
}
