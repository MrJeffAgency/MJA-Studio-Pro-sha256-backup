import { NextResponse } from "next/server";
import { parseJson, toErrorResponse } from "@/lib/api";
import { consumeAuthToken } from "@/lib/auth/users";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

export async function POST(request: Request) {
  try {
    const { token } = await parseJson(request, z.object({ token: z.string().min(10) }));
    const userId = await consumeAuthToken(token, "email_verify");
    await db.update(users).set({ emailVerifiedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, userId));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
