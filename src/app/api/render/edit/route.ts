import { NextResponse } from "next/server";
import { toErrorResponse, parseJson } from "@/lib/api";
import { requireVerifiedUser } from "@/lib/auth/session";
import { enqueueJob } from "@/lib/jobs/queue";
import { estimateCreditCost } from "@/lib/credits";
import { z } from "zod";

export async function POST(request: Request) {
  try {
    const { user } = await requireVerifiedUser();
    const input = await parseJson(request, z.object({ timeline: z.any(), aspectRatio: z.string().default("16:9"), quality: z.enum(["480p","720p","1080p"]).default("720p"), projectId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid UUID").optional() }));
    const job = await enqueueJob({ userId: user.id, projectId: input.projectId ?? null, kind: "render_edit", input, creditsCost: estimateCreditCost("render_edit") });
    return NextResponse.json({ job }, { status: 202 });
  } catch (error) { return toErrorResponse(error); }
}
