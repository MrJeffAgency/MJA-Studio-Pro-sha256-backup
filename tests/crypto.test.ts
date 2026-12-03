import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  hmacSha256,
  safeEqual,
  sha256,
  verifyPassword,
} from "@/lib/crypto";

describe("crypto", () => {
  it("hashes and verifies passwords", () => {
    const hash = hashPassword("correct horse battery staple");
    expect(verifyPassword("correct horse battery staple", hash)).toBe(true);
    expect(verifyPassword("wrong password", hash)).toBe(false);
  });

  it("compares strings safely", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "ab")).toBe(false);
  });

  it("creates stable sha256/hmac", () => {
    expect(sha256("hello")).toHaveLength(64);
    expect(hmacSha256("secret", "payload")).toBe(hmacSha256("secret", "payload"));
    expect(hmacSha256("secret", "payload")).not.toBe(hmacSha256("secret2", "payload"));
  });

  it("encrypts and decrypts secrets", () => {
    const enc = encryptSecret("top-secret-token");
    expect(enc).toMatch(/^v1\./);
    expect(decryptSecret(enc)).toBe("top-secret-token");
  });
});
