import { NextResponse } from "next/server";
import { parseJson, toErrorResponse } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { changePassword } from "@/lib/auth/users";
import { z } from "zod";

export async function POST(request: Request) {
  try {
    const { user } = await requireApiUser();
    const { currentPassword, newPassword } = await parseJson(request, z.object({ currentPassword: z.string().default(""), newPassword: z.string().min(8).max(200) }));
    await changePassword(user.id, currentPassword, newPassword);
    return NextResponse.json({ ok: true });
  } catch (error) { return toErrorResponse(error); }
}
