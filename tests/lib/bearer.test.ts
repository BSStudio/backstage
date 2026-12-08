import { describe, expect, it } from "vitest";
import { bearerToken, unauthorized } from "@/lib/bearer";

function req(authorization?: string) {
  return new Request("http://localhost", {
    headers: authorization ? { authorization } : {},
  });
}

describe("bearerToken", () => {
  it.each(["Bearer abc", "bearer abc"])(
    "reads the token out of %j",
    (header) => {
      expect(bearerToken(req(header))).toBe("abc");
    },
  );

  it.each([undefined, "Basic abc", "Bearer "])(
    "finds no token in %j",
    (header) => {
      expect(bearerToken(req(header))).toBeNull();
    },
  );
});

describe("unauthorized", () => {
  it("is a 401 that names the scheme", () => {
    expect(unauthorized().status).toBe(401);
    expect(unauthorized().headers.get("WWW-Authenticate")).toBe("Bearer");
  });
});
