import { NextResponse } from "next/server";
import { parseJson, toErrorResponse } from "@/lib/api";
import { loginSchema } from "@/lib/validation";
import { authenticateUser, recordAudit } from "@/lib/auth/users";
import { createSession, clientIp } from "@/lib/auth/session";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, "login", 15, 600);
    const input = await parseJson(request, loginSchema);
    const user = await authenticateUser(input.email, input.password);
    await createSession(user.id, { ip: clientIp(request), userAgent: request.headers.get("user-agent") ?? undefined });
    await recordAudit(user.id, "auth.login", undefined, clientIp(request));
    return NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role, avatarUrl: user.avatarUrl },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
