import { NextResponse } from "next/server";
import { parseJson, toErrorResponse } from "@/lib/api";
import { resetPasswordSchema } from "@/lib/validation";
import { consumeAuthToken } from "@/lib/auth/users";
import { hashPassword } from "@/lib/crypto";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, "reset-password", 10, 600);
    const { token, password } = await parseJson(request, resetPasswordSchema);
    const userId = await consumeAuthToken(token, "password_reset");
    await db
      .update(users)
      .set({ passwordHash: hashPassword(password), updatedAt: new Date() })
      .where(eq(users.id, userId));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
