import { describe, expect, it } from "vitest";
import { decodeOAuthState, encodeOAuthState } from "@/lib/auth/oauth";
import { userIdForKey } from "@/lib/storage";

describe("OAuth state", () => {
  it("round-trips a signed state payload", () => {
    const payload = {
      state: "abc123",
      provider: "github" as const,
      intent: "connect" as const,
      next: "/settings",
      userId: "11111111-1111-4111-8111-111111111111",
    };
    const encoded = encodeOAuthState(payload);
    expect(decodeOAuthState(encoded)).toEqual(payload);
  });

  it("rejects a tampered state payload", () => {
    const encoded = encodeOAuthState({
      state: "abc123",
      provider: "github",
      intent: "login",
      next: "/dashboard",
    });
    const [body, signature] = encoded.split(".");
    expect(decodeOAuthState(`${body}x.${signature}`)).toBeNull();
    expect(decodeOAuthState("not-a-valid-state")).toBeNull();
  });
});

describe("storage keys", () => {
  it("extracts the owning user id", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(userIdForKey(`${id}/asset.png`)).toBe(id);
  });

  it("returns null for keys without a user id", () => {
    expect(userIdForKey("asset.png")).toBeNull();
  });
});
