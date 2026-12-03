import { NextResponse } from "next/server";
import { parseJson, toErrorResponse } from "@/lib/api";
import { registerSchema } from "@/lib/validation";
import { createUser, issueAuthToken, recordAudit } from "@/lib/auth/users";
import { createSession } from "@/lib/auth/session";
import { clientIp } from "@/lib/auth/session";
import { enforceRateLimit } from "@/lib/rate-limit";
import { sendEmail, authEmailTemplate } from "@/lib/email";
import { env } from "@/lib/env";

export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, "register", 8, 600);
    const input = await parseJson(request, registerSchema);
    const user = await createUser(input);
    await recordAudit(user.id, "auth.register", { email: user.email }, clientIp(request));

    if (env.email.requireVerification) {
      const token = await issueAuthToken(user.id, "email_verify");
      const link = `${env.appUrl}/verify-email?token=${encodeURIComponent(token)}`;
      const tpl = authEmailTemplate(
        "Verify your email",
        "Confirm your email address to finish setting up MJA Studio Pro.",
        link,
      );
      await sendEmail({ to: user.email, subject: "Verify your MJA Studio Pro email", ...tpl });
    }

    await createSession(user.id, { ip: clientIp(request), userAgent: request.headers.get("user-agent") ?? undefined });
    return NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      requiresEmailVerification: env.email.requireVerification,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
