import { NextResponse } from "next/server";
import { toErrorResponse, parseJson } from "@/lib/api";
import { requireVerifiedUser } from "@/lib/auth/session";
import { videoRequestSchema } from "@/lib/validation";
import { enqueueJob } from "@/lib/jobs/queue";
import { estimateCreditCost } from "@/lib/credits";

export async function POST(request: Request) {
  try {
    const { user } = await requireVerifiedUser();
    const input = await parseJson(request, videoRequestSchema);
    const job = await enqueueJob({
      userId: user.id, projectId: input.projectId ?? null, kind: "video",
      input: { prompt: input.prompt, script: input.script, style: input.style, aspectRatio: input.aspectRatio, durationSeconds: input.durationSeconds, resolution: input.resolution, voice: input.voice, language: input.language, subtitles: input.subtitles },
      creditsCost: estimateCreditCost("video"),
    });
    return NextResponse.json({ job }, { status: 202 });
  } catch (error) { return toErrorResponse(error); }
}
