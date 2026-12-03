import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { requireApiUser } from "@/lib/auth/session";
import { parseJson, toErrorResponse } from "@/lib/api";
import { updateProfileSchema } from "@/lib/validation";
import { normalizeEmail } from "@/lib/auth/users";

export async function PATCH(request: Request) {
  try {
    const { user } = await requireApiUser();
    const input = await parseJson(request, updateProfileSchema);
    const updates: any = { updatedAt: new Date() };
    if (input.name) updates.name = input.name;
    if (input.email) updates.email = normalizeEmail(input.email);
    if (input.avatarUrl !== undefined) updates.avatarUrl = input.avatarUrl;
    const [updated] = await db.update(users).set(updates).where(eq(users.id, user.id)).returning();
    return NextResponse.json({ user: { id: updated!.id, name: updated!.name, email: updated!.email, role: updated!.role } });
  } catch (error) { return toErrorResponse(error); }
}
