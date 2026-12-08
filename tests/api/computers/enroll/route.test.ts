import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashComputerSecret } from "@/lib/computer-tokens";
import { getTestPrisma, mockPrisma } from "../../../setup";

const { mockLogger } = vi.hoisted(() => ({
  mockLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const CODE = "the-code";

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  mockPrisma();
  vi.doMock("@/lib/observability/logger", () => ({ logger: mockLogger }));

  await getTestPrisma().computer.create({
    data: {
      id: "nle4",
      name: "NLE4",
      installCodeHash: hashComputerSecret(CODE),
      installCodeExpiresAt: new Date(Date.now() + 60_000),
    },
  });
});

async function enroll(body: string) {
  const { POST } = await import("@/app/api/computers/enroll/route");
  return POST(
    new NextRequest(new URL("/api/computers/enroll", "http://localhost"), {
      method: "POST",
      body,
    }),
  );
}

describe("POST /api/computers/enroll", () => {
  it("exchanges the code for the machine's id, name and token", async () => {
    const response = await enroll(JSON.stringify({ code: CODE }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      computerId: "nle4",
      name: "NLE4",
      token: expect.any(String),
    });
  });

  it("logs which machine enrolled and neither secret", async () => {
    await enroll(JSON.stringify({ code: CODE }));

    expect(mockLogger.info.mock.calls).toEqual([
      ["computers.enroll", { computerId: "nle4" }],
    ]);
  });

  it("answers 401 for a code that does not work", async () => {
    const response = await enroll(JSON.stringify({ code: "another" }));

    expect(response.status).toBe(401);
    expect(mockLogger.info).not.toHaveBeenCalled();
  });

  it.each([
    ["a body that is not JSON", "not json"],
    ["a body without a code", "{}"],
  ])("answers 400 for %s", async (_label, body) => {
    expect((await enroll(body)).status).toBe(400);
  });
});
