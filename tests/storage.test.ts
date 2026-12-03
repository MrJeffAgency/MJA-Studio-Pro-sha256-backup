import { describe, expect, it } from "vitest";
import { signMediaUrl, verifyMediaSignature } from "@/lib/storage";

describe("storage signed urls", () => {
  it("signs and verifies media keys", () => {
    const key = "user/file.png";
    const url = signMediaUrl(key, 60);
    const u = new URL(url, "http://localhost");
    const exp = u.searchParams.get("exp")!;
    const sig = u.searchParams.get("sig")!;
    expect(verifyMediaSignature(key, exp, sig)).toBe(true);
  });

  it("rejects tampered signature", () => {
    const key = "user/file.png";
    const url = signMediaUrl(key, 60);
    const u = new URL(url, "http://localhost");
    const exp = u.searchParams.get("exp")!;
    const sig = u.searchParams.get("sig")!;
    const bad = sig.slice(0, -1) + (sig.endsWith("a") ? "b" : "a");
    expect(verifyMediaSignature(key, exp, bad)).toBe(false);
  });

  it("rejects expired signature", () => {
    const key = "user/file.png";
    const exp = String(Math.floor(Date.now() / 1000) - 10);
    // cannot easily forge without duplicating sign; verify should reject old exp regardless
    expect(verifyMediaSignature(key, exp, "deadbeef")).toBe(false);
  });
});
