import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Actor } from "@/lib/permissions";
import {
  buildComputerRdp,
  deleteComputer,
  listComputers,
  recordComputerPing,
  updateComputer,
} from "@/lib/services/computers";
import { getTestPrisma } from "../setup";

const ADMIN: Actor = { id: "admin-id", role: "ADMIN" };
const LEADER: Actor = { id: "leader-id", role: "LEADER" };
const MEMBER: Actor = { id: "member-id", role: "MEMBER" };

const AGENT = { sub: "agent-nle4-sub" };

const PING = {
  metadata: {
    os: "Windows 11 Pro",
    cpuPercent: 12,
    memoryPercent: 41.4,
    diskPercent: 78,
    loggedInUser: "BSS\\nkovacs",
    locked: false,
    agentVersion: "1.0.0",
  },
};

beforeEach(async () => {
  await getTestPrisma().member.createMany({
    data: [ADMIN, LEADER].map(({ id }) => ({
      id,
      firstName: "Vezető",
      lastName: "Tag",
      email: `${id}@example.com`,
      joinedSemester: "2025/2026/1",
    })),
  });
});

describe("recordComputerPing", () => {
  it("registers a machine on its first ping", async () => {
    const prisma = getTestPrisma();

    const { computer, registered } = await recordComputerPing(
      prisma,
      "nle4",
      PING,
      AGENT,
    );

    expect(registered).toBe(true);
    expect(computer.id).toBe("nle4");
    expect(computer.name).toBe("NLE4");
    expect(computer.kind).toBe("EDITING");
    expect(computer.agentSub).toBe(AGENT.sub);
    expect(computer.metadata).toMatchObject({ os: "Windows 11 Pro" });
    expect(await prisma.computer.count()).toBe(1);
  });

  it("replaces the metadata and reports not registered on later pings", async () => {
    const prisma = getTestPrisma();
    await recordComputerPing(prisma, "nle4", PING, AGENT);

    const { computer, registered } = await recordComputerPing(
      prisma,
      "nle4",
      { metadata: { cpuPercent: 90 } },
      AGENT,
    );

    expect(registered).toBe(false);
    expect(computer.metadata).toEqual({ cpuPercent: 90 });
    expect(await prisma.computer.count()).toBe(1);
  });

  it("moves lastSeenAt forward", async () => {
    const prisma = getTestPrisma();
    const first = await recordComputerPing(prisma, "nle4", PING, AGENT);

    const second = await recordComputerPing(prisma, "nle4", PING, AGENT);

    expect(second.computer.lastSeenAt.getTime()).toBeGreaterThanOrEqual(
      first.computer.lastSeenAt.getTime(),
    );
  });

  it("defaults metadata to an empty object", async () => {
    const { computer } = await recordComputerPing(
      getTestPrisma(),
      "nle6",
      {},
      AGENT,
    );

    expect(computer.metadata).toEqual({});
  });

  it("strips metadata keys the agent is not allowed to report", async () => {
    const { computer } = await recordComputerPing(
      getTestPrisma(),
      "nle6",
      { metadata: { cpuPercent: 5, secrets: "nope" } },
      AGENT,
    );

    expect(computer.metadata).toEqual({ cpuPercent: 5 });
  });

  it("keeps a null loggedInUser apart from an absent one", async () => {
    const prisma = getTestPrisma();

    const signedOut = await recordComputerPing(
      prisma,
      "nle4",
      { metadata: { loggedInUser: null } },
      AGENT,
    );
    const notReported = await recordComputerPing(
      prisma,
      "nle6",
      { metadata: {} },
      AGENT,
    );

    expect(signedOut.computer.metadata).toEqual({ loggedInUser: null });
    expect(notReported.computer.metadata).toEqual({});
  });

  it("records the signed-in user and whether the screen is locked", async () => {
    const { computer } = await recordComputerPing(
      getTestPrisma(),
      "nle4",
      { metadata: { loggedInUser: "BSS\\nkovacs", locked: true } },
      AGENT,
    );

    expect(computer.metadata).toEqual({
      loggedInUser: "BSS\\nkovacs",
      locked: true,
    });
  });

  it("keeps no occupancy for a machine that is not an editing station", async () => {
    const prisma = getTestPrisma();
    await prisma.computer.create({
      data: {
        id: "ingest",
        name: "Ingest",
        kind: "OTHER",
        agentSub: AGENT.sub,
        lastSeenAt: new Date(),
        metadata: {},
      },
    });

    const { computer } = await recordComputerPing(
      prisma,
      "ingest",
      { metadata: { cpuPercent: 5, loggedInUser: "ingest", locked: false } },
      AGENT,
    );

    expect(computer.metadata).toEqual({ cpuPercent: 5 });
  });

  it.each([
    ["an uppercase slug", "NLE4"],
    ["a slug with a slash", "nle/4"],
    ["a single character", "n"],
    ["a leading hyphen", "-nle4"],
    ["an empty string", ""],
  ])("rejects %s", async (_label, id) => {
    await expect(
      recordComputerPing(getTestPrisma(), id, PING, AGENT),
    ).rejects.toThrow(ValidationError);
  });

  it.each([
    ["no body at all", null],
    ["a body that is not an object", "nle4"],
    ["an out-of-range percentage", { metadata: { cpuPercent: 120 } }],
    ["a non-numeric percentage", { metadata: { cpuPercent: "12" } }],
  ])("rejects a ping with %s", async (_label, body) => {
    await expect(
      recordComputerPing(getTestPrisma(), "nle4", body, AGENT),
    ).rejects.toThrow(ValidationError);
  });

  it("refuses an agent that did not claim the machine", async () => {
    const prisma = getTestPrisma();
    await recordComputerPing(prisma, "nle4", PING, AGENT);

    await expect(
      recordComputerPing(prisma, "nle4", PING, { sub: "agent-nle6-sub" }),
    ).rejects.toThrow(ForbiddenError);

    const computer = await prisma.computer.findUnique({
      where: { id: "nle4" },
    });
    expect(computer?.agentSub).toBe(AGENT.sub);
  });
});

describe("listComputers", () => {
  it("returns an empty list when nothing has registered", async () => {
    expect(await listComputers(getTestPrisma())).toEqual([]);
  });

  it("orders by id and derives the status from the ping window", async () => {
    const prisma = getTestPrisma();
    const now = new Date("2026-09-03T12:00:00Z");
    await prisma.computer.createMany({
      data: [
        {
          id: "nle7",
          name: "Hetes",
          kind: "OTHER",
          agentSub: "s7",
          lastSeenAt: new Date("2026-09-03T11:00:00Z"),
          metadata: { cpuPercent: 3 },
        },
        {
          id: "nle4",
          name: "NLE4",
          agentSub: "s4",
          lastSeenAt: new Date("2026-09-03T11:59:00Z"),
          metadata: { os: "Windows 11 Pro" },
        },
      ],
    });

    const computers = await listComputers(prisma, now);

    expect(computers.map((c) => c.id)).toEqual(["nle4", "nle7"]);
    expect(computers.map((c) => c.name)).toEqual(["NLE4", "Hetes"]);
    expect(computers.map((c) => c.kind)).toEqual(["EDITING", "OTHER"]);
    expect(computers[0].status).toBe("ONLINE");
    expect(computers[0].metadata).toEqual({ os: "Windows 11 Pro" });
    expect(computers[1].status).toBe("OFFLINE");
  });

  it("survives a row whose metadata no longer matches the schema", async () => {
    const prisma = getTestPrisma();
    await prisma.computer.create({
      data: {
        id: "nle4",
        name: "NLE4",
        agentSub: "s4",
        lastSeenAt: new Date(),
        metadata: "not an object",
      },
    });

    const [computer] = await listComputers(prisma);

    expect(computer.metadata).toEqual({});
  });
});

describe("updateComputer", () => {
  beforeEach(async () => {
    await recordComputerPing(getTestPrisma(), "nle4", PING, AGENT);
  });

  it("changes the name and the type, and records both", async () => {
    const prisma = getTestPrisma();

    const computer = await updateComputer(
      prisma,
      "nle4",
      { name: " Ingest ", kind: "OTHER" },
      LEADER,
    );

    expect(computer).toMatchObject({
      id: "nle4",
      name: "Ingest",
      kind: "OTHER",
    });
    expect(await prisma.auditLog.findMany()).toMatchObject([
      {
        actorId: LEADER.id,
        targetLabel: "Ingest",
        action: "COMPUTER_UPDATED",
        diff: {
          name: { old: "NLE4", new: "Ingest" },
          kind: { old: "EDITING", new: "OTHER" },
        },
      },
    ]);
  });

  it("forgets the occupancy of a machine that stops being an editing station", async () => {
    const { loggedInUser, locked, ...rest } = PING.metadata;

    const computer = await updateComputer(
      getTestPrisma(),
      "nle4",
      { kind: "OTHER" },
      LEADER,
    );

    expect(computer.metadata).toEqual(rest);
  });

  it("keeps the occupancy of a machine that is only renamed", async () => {
    const computer = await updateComputer(
      getTestPrisma(),
      "nle4",
      { name: "Négyes" },
      LEADER,
    );

    expect(computer.metadata).toEqual(PING.metadata);
  });

  it("writes nothing when nothing changed", async () => {
    const prisma = getTestPrisma();

    await updateComputer(
      prisma,
      "nle4",
      { name: "NLE4", kind: "EDITING" },
      LEADER,
    );

    expect(await prisma.auditLog.count()).toBe(0);
  });

  it.each([
    ["a blank name", { name: "  " }],
    ["a name too long for a card", { name: "x".repeat(41) }],
    ["an unknown type", { kind: "SERVER" }],
  ])("rejects %s", async (_label, input) => {
    await expect(
      updateComputer(getTestPrisma(), "nle4", input, LEADER),
    ).rejects.toThrow(ValidationError);
  });

  it("throws NotFoundError for an unknown machine", async () => {
    await expect(
      updateComputer(getTestPrisma(), "nope", { name: "X" }, LEADER),
    ).rejects.toThrow(NotFoundError);
  });

  it("refuses a member", async () => {
    await expect(
      updateComputer(getTestPrisma(), "nle4", { name: "X" }, MEMBER),
    ).rejects.toThrow(ForbiddenError);
  });
});

describe("deleteComputer", () => {
  async function seed() {
    await getTestPrisma().computer.create({
      data: {
        id: "nle4",
        name: "Négyes",
        agentSub: AGENT.sub,
        lastSeenAt: new Date(),
        metadata: {},
      },
    });
  }

  it("removes the machine and writes an audit entry", async () => {
    const prisma = getTestPrisma();
    await seed();

    expect(await deleteComputer(prisma, "nle4", LEADER)).toEqual({
      deleted: true,
    });
    expect(await prisma.computer.count()).toBe(0);

    const audit = await prisma.auditLog.findFirst();
    expect(audit).toMatchObject({
      actorId: LEADER.id,
      targetLabel: "Négyes",
      action: "COMPUTER_DELETED",
      diff: { name: { old: "Négyes", new: null } },
    });
  });

  it("throws NotFoundError for an unknown machine", async () => {
    await expect(
      deleteComputer(getTestPrisma(), "nope", ADMIN),
    ).rejects.toThrow(NotFoundError);
  });

  it("refuses a member", async () => {
    await seed();

    await expect(
      deleteComputer(getTestPrisma(), "nle4", MEMBER),
    ).rejects.toThrow(ForbiddenError);
    expect(await getTestPrisma().computer.count()).toBe(1);
  });
});

describe("buildComputerRdp", () => {
  beforeEach(async () => {
    vi.stubEnv("COMPUTER_RDP_HOST_SUFFIX", "example.hu");
    vi.stubEnv("COMPUTER_RDP_PORT", "13389");
    vi.stubEnv("COMPUTER_RDP_AD_DOMAIN", "BSS");

    await recordComputerPing(getTestPrisma(), "nle4", PING, AGENT);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("names the file after the machine and addresses it at the configured host", async () => {
    const file = await buildComputerRdp(getTestPrisma(), "nle4", "jkovacs");

    expect(file.filename).toBe("NLE4.rdp");
    expect(file.content).toContain("full address:s:nle4.example.hu:13389");
  });

  it("prefills the account the caller asked with", async () => {
    const file = await buildComputerRdp(getTestPrisma(), "nle4", "jkovacs");

    expect(file.content).toContain("username:s:BSS\\jkovacs");
  });

  it("names the file after the id, since a header cannot carry every name", async () => {
    const prisma = getTestPrisma();
    await prisma.computer.update({
      where: { id: "nle4" },
      data: { name: "Fűnyíró" },
    });

    const file = await buildComputerRdp(prisma, "nle4", "jkovacs");

    expect(file.filename).toBe("NLE4.rdp");
  });

  it("refuses a machine that is not an editing station", async () => {
    const prisma = getTestPrisma();
    await prisma.computer.update({
      where: { id: "nle4" },
      data: { kind: "OTHER" },
    });

    await expect(buildComputerRdp(prisma, "nle4", "jkovacs")).rejects.toThrow(
      NotFoundError,
    );
  });

  it("refuses a machine that has never pinged", async () => {
    await expect(
      buildComputerRdp(getTestPrisma(), "nle9", "jkovacs"),
    ).rejects.toThrow(NotFoundError);
  });

  it("refuses when the deployment names no workstation DNS", async () => {
    vi.stubEnv("COMPUTER_RDP_HOST_SUFFIX", undefined);

    await expect(
      buildComputerRdp(getTestPrisma(), "nle4", "jkovacs"),
    ).rejects.toThrow(NotFoundError);
  });
});
