import { describe, expect, it } from "vitest";
import {
  createProjectSchema,
  loginSchema,
  registerSchema,
  textRequestSchema,
} from "@/lib/validation";

describe("validation", () => {
  it("accepts valid register payload", () => {
    const out = registerSchema.parse({
      email: "person@example.com",
      password: "Password123!",
      name: "Person",
    });
    expect(out.email).toBe("person@example.com");
  });

  it("rejects short password", () => {
    expect(() =>
      registerSchema.parse({ email: "a@b.com", password: "short", name: "A" }),
    ).toThrow();
  });

  it("rejects invalid login email", () => {
    expect(() => loginSchema.parse({ email: "nope", password: "x" })).toThrow();
  });

  it("accepts non-RFC4122 DB-style UUID projectId", () => {
    const out = textRequestSchema.parse({
      prompt: "Hello there",
      projectId: "17aa3ba4-f347-2646-2f9f-796d702e69c5",
    });
    expect(out.projectId).toBe("17aa3ba4-f347-2646-2f9f-796d702e69c5");
  });

  it("rejects bad UUID", () => {
    expect(() =>
      textRequestSchema.parse({ prompt: "Hello there", projectId: "not-a-uuid" }),
    ).toThrow();
  });

  it("requires project title", () => {
    expect(() => createProjectSchema.parse({ title: "", kind: "video" })).toThrow();
  });
});
