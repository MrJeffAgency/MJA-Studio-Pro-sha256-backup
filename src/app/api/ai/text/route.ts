import { NextResponse } from "next/server";
import { toErrorResponse, parseJson } from "@/lib/api";
import { requireVerifiedUser } from "@/lib/auth/session";
import { textRequestSchema, imageRequestSchema, musicRequestSchema, videoRequestSchema, speechRequestSchema } from "@/lib/validation";
import { enqueueJob } from "@/lib/jobs/queue";
import { estimateCreditCost } from "@/lib/credits";

export async function POST(request: Request) {
  try {
    const { user } = await requireVerifiedUser();
    const input = await parseJson(request, textRequestSchema);
    const job = await enqueueJob({
      userId: user.id, projectId: input.projectId ?? null, kind: "text",
      input: { prompt: input.prompt, system: input.system, maxTokens: input.maxTokens, jsonMode: input.jsonMode },
      creditsCost: estimateCreditCost("text"),
    });
    return NextResponse.json({ job }, { status: 202 });
  } catch (error) { return toErrorResponse(error); }
}
