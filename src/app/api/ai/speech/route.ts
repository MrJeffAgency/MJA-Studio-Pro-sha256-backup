import { NextResponse } from "next/server";
import { toErrorResponse, parseJson } from "@/lib/api";
import { requireVerifiedUser } from "@/lib/auth/session";
import { speechRequestSchema } from "@/lib/validation";
import { enqueueJob } from "@/lib/jobs/queue";
import { estimateCreditCost } from "@/lib/credits";

export async function POST(request: Request) {
  try {
    const { user } = await requireVerifiedUser();
    const input = await parseJson(request, speechRequestSchema);
    const job = await enqueueJob({
      userId: user.id, kind: "speech",
      input: { text: input.text, voice: input.voice, format: input.format },
      creditsCost: estimateCreditCost("speech"),
    });
    return NextResponse.json({ job }, { status: 202 });
  } catch (error) { return toErrorResponse(error); }
}
