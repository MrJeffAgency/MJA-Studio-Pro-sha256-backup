import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { deleteUserAccount } from "@/lib/auth/users";
import { destroyCurrentSession } from "@/lib/auth/session";

export async function DELETE() {
  try {
    const { user } = await requireApiUser();
    await deleteUserAccount(user.id);
    await destroyCurrentSession();
    return NextResponse.json({ ok: true });
  } catch (error) { return toErrorResponse(error); }
}
