import { NextResponse } from "next/server";
import { parseJson, toErrorResponse } from "@/lib/api";
import { forgotPasswordSchema, resetPasswordSchema } from "@/lib/validation";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { normalizeEmail, issueAuthToken, consumeAuthToken } from "@/lib/auth/users";
import { hashPassword } from "@/lib/crypto";
import { sendEmail, authEmailTemplate } from "@/lib/email";
import { env } from "@/lib/env";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, "forgot-password", 6, 600);
    const { email } = await parseJson(request, forgotPasswordSchema);
    const normalized = normalizeEmail(email);
    const [user] = await db.select().from(users).where(eq(users.email, normalized)).limit(1);
    if (user) {
      const token = await issueAuthToken(user.id, "password_reset");
      const link = `${env.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
      const tpl = authEmailTemplate(
        "Reset your password",
        "Use the button below to choose a new password for your MJA Studio Pro account.",
        link,
      );
      await sendEmail({ to: user.email, subject: "Reset your MJA Studio Pro password", ...tpl });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
