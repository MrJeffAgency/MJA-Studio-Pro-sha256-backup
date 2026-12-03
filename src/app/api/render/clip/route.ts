import { NextResponse } from "next/server";
import { toErrorResponse, parseJson } from "@/lib/api";
import { requireVerifiedUser } from "@/lib/auth/session";
import { enqueueJob } from "@/lib/jobs/queue";
import { estimateCreditCost } from "@/lib/credits";
import { z } from "zod";

export async function POST(request: Request) {
  try {
    const { user } = await requireVerifiedUser();
    const input = await parseJson(request, z.object({ assetId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid UUID"), start: z.number().min(0), end: z.number().min(0.5), aspectRatio: z.string().default("16:9"), projectId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid UUID").optional() }));
    if (input.end <= input.start) return NextResponse.json({ error: "end must be after start" }, { status: 422 });
    const job = await enqueueJob({ userId: user.id, projectId: input.projectId ?? null, kind: "export_clip", input, creditsCost: estimateCreditCost("export_clip") });
    return NextResponse.json({ job }, { status: 202 });
  } catch (error) { return toErrorResponse(error); }
}
