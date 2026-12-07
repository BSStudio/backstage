import { describe, expect, it } from "vitest";
import {
  emailChangeConfirmPath,
  hashEmailChangeToken,
  mintEmailChangeToken,
} from "@/lib/email-change";

describe("mintEmailChangeToken", () => {
  it("returns 256 bits encoded as unpadded base64url", () => {
    const token = mintEmailChangeToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
  });

  it("never repeats itself", () => {
    const tokens = new Set(
      Array.from({ length: 50 }, () => mintEmailChangeToken()),
    );

    expect(tokens.size).toBe(50);
  });
});

describe("hashEmailChangeToken", () => {
  it("is the SHA-256 digest in lowercase hex", () => {
    expect(hashEmailChangeToken("test")).toBe(
      "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    );
  });
});

describe("emailChangeConfirmPath", () => {
  it("puts the token in the path, which survives the login redirect", () => {
    expect(emailChangeConfirmPath("abc_-1")).toBe("/email-change/abc_-1");
  });
});
