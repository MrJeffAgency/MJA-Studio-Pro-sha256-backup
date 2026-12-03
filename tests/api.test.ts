import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ApiError, parseJson, toErrorResponse } from "@/lib/api";

describe("api helpers", () => {
  it("formats ApiError safely", async () => {
    const res = toErrorResponse(new ApiError(403, "Nope", "forbidden"));
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({ error: "Nope", code: "forbidden" });
  });

  it("formats ZodError as validation_error", async () => {
    const schema = z.object({ name: z.string().min(1) });
    let err: unknown;
    try { schema.parse({ name: "" }); } catch (e) { err = e; }
    const res = toErrorResponse(err);
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.code).toBe("validation_error");
  });

  it("hides unexpected errors", async () => {
    const res = toErrorResponse(new Error("secret stack detail"));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("Something went wrong. Please try again.");
    expect(JSON.stringify(body)).not.toContain("secret stack detail");
  });

  it("parseJson rejects invalid json", async () => {
    const req = new Request("http://test", { method: "POST", body: "{", headers: { "Content-Type": "application/json" } });
    await expect(parseJson(req, z.object({}))).rejects.toMatchObject({ status: 400, code: "invalid_json" });
  });
});
