import { describe, expect, it } from "vitest";
import { hashComputerSecret, mintComputerSecret } from "@/lib/computer-tokens";

describe("mintComputerSecret", () => {
  it("is 256 random bits, safe inside a quoted shell argument", () => {
    expect(mintComputerSecret()).toMatch(/^[\w-]{43}$/);
    expect(mintComputerSecret()).not.toBe(mintComputerSecret());
  });
});

describe("hashComputerSecret", () => {
  it("is a stable SHA-256 digest that does not contain the secret", () => {
    const secret = mintComputerSecret();

    expect(hashComputerSecret(secret)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashComputerSecret(secret)).toBe(hashComputerSecret(secret));
    expect(hashComputerSecret(secret)).not.toContain(secret);
  });
});
