import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, code = "error", details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function jsonError(
  message: string,
  status = 400,
  code = "error",
  details?: unknown,
) {
  return NextResponse.json({ error: message, code, details }, { status });
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

/** Normalize errors into safe JSON. Never leaks stack traces or secrets. */
export function toErrorResponse(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return jsonError(error.message, error.status, error.code, error.details);
  }
  if (error instanceof ZodError) {
    const first = error.issues[0];
    return jsonError(
      first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input",
      422,
      "validation_error",
      error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    );
  }
  console.error("[api] unhandled error:", error instanceof Error ? error.message : error);
  return jsonError("Something went wrong. Please try again.", 500, "internal_error");
}

export async function parseJson<T>(request: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, "Request body must be valid JSON.", "invalid_json");
  }
  return schema.parse(body);
}

export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return; // same-origin fetch from server or non-browser client
  const host = request.headers.get("host");
  try {
    const originHost = new URL(origin).host;
    if (host && originHost !== host) {
      throw new ApiError(403, "Cross-origin request blocked.", "csrf");
    }
  } catch {
    throw new ApiError(403, "Invalid origin.", "csrf");
  }
}

export function escapeLike(value: string): string {
  return value.replace(/[%_\\]/g, (m) => `\\${m}`);
}
