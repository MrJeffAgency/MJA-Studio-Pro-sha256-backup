import { NextResponse } from "next/server";
import { destroyCurrentSession } from "@/lib/auth/session";
import { toErrorResponse } from "@/lib/api";

export async function POST() {
  try {
    await destroyCurrentSession();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
