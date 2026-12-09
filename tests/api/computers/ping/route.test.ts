import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashComputerSecret } from "@/lib/computer-tokens";
import { getTestPrisma, mockPrisma } from "../../../setup";

const { mockLogger } = vi.hoisted(() => ({
  mockLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const TOKEN = "nle4-token";

const PING = JSON.stringify({
  metadata: { os: "Windows 11 Pro", cpuPercent: 12, loggedInUser: null },
});

beforeEach(async () => {
  vi.resetModules();
  vi.doUnmock("@/lib/services/computers");
  vi.clearAllMocks();
  mockPrisma();
  vi.doMock("@/lib/observability/logger", () => ({ logger: mockLogger }));

  await getTestPrisma().computer.create({
    data: {
      id: "nle4",
      name: "NLE4",
      tokenHash: hashComputerSecret(TOKEN),
    },
  });
});

async function importRoute() {
  return import("@/app/api/computers/ping/route");
}

function req(body = PING, authorization: string | null = `Bearer ${TOKEN}`) {
  return new NextRequest(new URL("/api/computers/ping", "http://localhost"), {
    method: "POST",
    headers: authorization ? { authorization } : {},
    body,
  });
}

describe("POST /api/computers/ping", () => {
  it.each([
    ["no token", null],
    ["an unknown token", "Bearer nope"],
  ])("answers 401 to %s", async (_label, authorization) => {
    const { POST } = await importRoute();

    const response = await POST(req(PING, authorization));

    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toBe("Bearer");
    expect(await getTestPrisma().computer.findFirst()).toMatchObject({
      lastSeenAt: null,
    });
  });

  it("records the ping of the machine the token belongs to, without logging it", async () => {
    const { POST } = await importRoute();

    const response = await POST(req());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      id: "nle4",
      lastSeenAt: expect.any(String),
    });
    expect(await getTestPrisma().computer.findFirst()).toMatchObject({
      metadata: { os: "Windows 11 Pro" },
    });
    expect(mockLogger.info).not.toHaveBeenCalled();
  });

  it("answers 401 when the machine is deleted while its ping is in flight", async () => {
    vi.doMock("@/lib/services/computers", async (importOriginal) => {
      const actual =
        await importOriginal<typeof import("@/lib/services/computers")>();
      return {
        ...actual,
        authenticateComputer: async (
          ...args: Parameters<typeof actual.authenticateComputer>
        ) => {
          const computer = await actual.authenticateComputer(...args);
          await getTestPrisma().computer.deleteMany();
          return computer;
        },
      };
    });
    const { POST } = await importRoute();

    expect((await POST(req())).status).toBe(401);
  });

  it("answers 400 for a body that is not JSON at all", async () => {
    const { POST } = await importRoute();

    expect((await POST(req("not json"))).status).toBe(400);
  });

  it("logs which field a rejected body failed on", async () => {
    const { POST } = await importRoute();

    const response = await POST(
      req(JSON.stringify({ metadata: { cpuPercent: 140 } })),
    );

    expect(response.status).toBe(400);
    expect(mockLogger.warn).toHaveBeenCalledWith(
      "computers.ping",
      expect.objectContaining({
        computerId: "nle4",
        outcome: "error",
        details: expect.objectContaining({
          properties: expect.objectContaining({
            metadata: expect.objectContaining({
              properties: expect.objectContaining({
                cpuPercent: expect.anything(),
              }),
            }),
          }),
        }),
      }),
    );
  });

  it("logs a failure of its own without details", async () => {
    vi.doMock("@/lib/services/computers", async (importOriginal) => ({
      ...(await importOriginal<typeof import("@/lib/services/computers")>()),
      recordComputerPing: vi.fn().mockRejectedValue(new Error("boom")),
    }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { POST } = await importRoute();

    expect((await POST(req())).status).toBe(500);
    expect(mockLogger.warn).toHaveBeenCalledWith("computers.ping", {
      computerId: "nle4",
      outcome: "error",
      message: "boom",
      details: undefined,
    });
  });

  it("rate limits an agent pinging in a loop", async () => {
    const { POST } = await importRoute();

    for (let i = 0; i < 10; i++) await POST(req());
    const response = await POST(req());

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBeTruthy();
    expect(mockLogger.warn).toHaveBeenCalledWith("computers.ping", {
      computerId: "nle4",
      outcome: "rate_limited",
    });
  });
});
