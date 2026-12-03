import { NextResponse } from "next/server";
import { toErrorResponse, parseJson } from "@/lib/api";
import { requireVerifiedUser } from "@/lib/auth/session";
import { musicRequestSchema } from "@/lib/validation";
import { enqueueJob } from "@/lib/jobs/queue";
import { estimateCreditCost } from "@/lib/credits";

export async function POST(request: Request) {
  try {
    const { user } = await requireVerifiedUser();
    const input = await parseJson(request, musicRequestSchema);
    const job = await enqueueJob({
      userId: user.id, projectId: input.projectId ?? null, kind: "music",
      input: { prompt: input.prompt, lyrics: input.lyrics, instrumental: input.instrumental, durationSeconds: input.durationSeconds, style: input.style, mood: input.mood },
      creditsCost: estimateCreditCost("music"),
    });
    return NextResponse.json({ job }, { status: 202 });
  } catch (error) { return toErrorResponse(error); }
}
