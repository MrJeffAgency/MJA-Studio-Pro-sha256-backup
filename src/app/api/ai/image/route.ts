import { NextResponse } from "next/server";
import { toErrorResponse, parseJson } from "@/lib/api";
import { requireVerifiedUser } from "@/lib/auth/session";
import { imageRequestSchema } from "@/lib/validation";
import { enqueueJob } from "@/lib/jobs/queue";
import { estimateCreditCost } from "@/lib/credits";

export async function POST(request: Request) {
  try {
    const { user } = await requireVerifiedUser();
    const input = await parseJson(request, imageRequestSchema);
    const job = await enqueueJob({
      userId: user.id, projectId: input.projectId ?? null, kind: "image", provider: input.provider,
      input: { prompt: input.prompt, negativePrompt: input.negativePrompt, aspectRatio: input.aspectRatio, count: input.count, style: input.style, sourceAssetId: input.sourceAssetId },
      creditsCost: estimateCreditCost("image", input.count),
    });
    return NextResponse.json({ job }, { status: 202 });
  } catch (error) { return toErrorResponse(error); }
}
