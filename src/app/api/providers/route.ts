import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { providerStatus } from "@/lib/providers";

export async function GET() {
  try {
    await requireApiUser();
    return NextResponse.json({ providers: providerStatus() });
  } catch (error) { return toErrorResponse(error); }
}
