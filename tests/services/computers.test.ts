import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Computer, Prisma } from "@/app/generated/prisma/client";
import { hashComputerSecret } from "@/lib/computer-tokens";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Actor } from "@/lib/permissions";
import {
  authenticateComputer,
  buildComputerRdp,
  createComputer,
  deleteComputer,
  issueInstallCode,
  listComputers,
  recordComputerPing,
  redeemInstallCode,
  updateComputer,
} from "@/lib/services/computers";
import { getTestPrisma } from "../setup";

const ADMIN: Actor = { id: "admin-id", role: "ADMIN" };
const LEADER: Actor = { id: "leader-id", role: "LEADER" };
const MEMBER: Actor = { id: "member-id", role: "MEMBER" };

const PING = {
  metadata: {
    os: "Windows 11 Pro",
    cpuPercent: 12,
    memoryPercent: 41.4,
    diskPercent: 78,
    ipAddresses: ["192.168.6.14", "203.0.113.83"],
    loggedInUser: "BSS\\nkovacs",
    locked: false,
    agentVersion: "1.0.0",
  },
};

afterEach(() => {
  vi.unstubAllEnvs();
});

function addComputer(
  data: Partial<Prisma.ComputerCreateInput> = {},
): Promise<Computer> {
  return getTestPrisma().computer.create({
    data: {
      id: "nle4",
      name: "NLE4",
      tokenHash: hashComputerSecret("nle4-token"),
      lastSeenAt: new Date(),
      ...data,
    },
  });
}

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

describe("createComputer", () => {
  const INPUT = { id: "nle4", name: "NLE4", kind: "EDITING" };

  it("adds a machine that waits for its agent, and returns its install code", async () => {
    const prisma = getTestPrisma();

    const issued = await createComputer(
      prisma,
      { id: " INGEST ", name: " Ingest ", kind: "OTHER" },
      LEADER,
    );

    expect(issued).toEqual({
      id: "ingest",
      name: "Ingest",
      code: expect.any(String),
    });
    expect(await prisma.computer.findMany()).toMatchObject([
      {
        id: "ingest",
        name: "Ingest",
        kind: "OTHER",
        tokenHash: null,
        installCodeHash: hashComputerSecret(issued.code),
        lastSeenAt: null,
        metadata: {},
      },
    ]);
  });

  it("records who added it, without the code", async () => {
    const prisma = getTestPrisma();

    await createComputer(prisma, INPUT, LEADER);

    const entries = await prisma.auditLog.findMany();
    expect(entries).toMatchObject([
      {
        actorId: LEADER.id,
        targetLabel: "NLE4",
        action: "COMPUTER_CREATED",
      },
    ]);
    expect(entries[0].diff).toEqual({ created: INPUT });
  });

  it("refuses an id that is taken", async () => {
    const prisma = getTestPrisma();
    await addComputer();

    await expect(createComputer(prisma, INPUT, LEADER)).rejects.toMatchObject({
      userMessage: "Ez az azonosító már foglalt",
    });
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it("passes on a failure that is not about the id", async () => {
    const prisma = getTestPrisma();

    // The audit entry's foreign key fails.
    const error = await createComputer(prisma, INPUT, {
      id: "not-a-member",
      role: "ADMIN",
    }).catch((error) => error);

    expect(error).toMatchObject({ code: "P2003" });
    expect(await prisma.computer.count()).toBe(0);
  });

  it.each([
    ["an id with an accent", { id: "vágó4" }],
    ["an id with a slash", { id: "nle/4" }],
    ["a single-character id", { id: "n" }],
    ["an id longer than 32 characters", { id: "n".repeat(33) }],
    ["an id with a leading hyphen", { id: "-nle4" }],
    ["no id", { id: undefined }],
    ["a blank name", { name: " " }],
    ["no type", { kind: undefined }],
  ])("rejects %s", async (_label, input) => {
    await expect(
      createComputer(getTestPrisma(), { ...INPUT, ...input }, LEADER),
    ).rejects.toThrow(ValidationError);
  });

  it("refuses a member", async () => {
    await expect(
      createComputer(getTestPrisma(), INPUT, MEMBER),
    ).rejects.toThrow(ForbiddenError);
  });
});

describe("issueInstallCode", () => {
  it("returns a new code and records who asked for it", async () => {
    const prisma = getTestPrisma();
    await addComputer();

    const issued = await issueInstallCode(prisma, "nle4", LEADER);

    expect(issued).toMatchObject({ id: "nle4", name: "NLE4" });
    const computer = await prisma.computer.findUnique({
      where: { id: "nle4" },
    });
    expect(computer?.installCodeHash).toBe(hashComputerSecret(issued.code));
    expect(await prisma.auditLog.findMany()).toMatchObject([
      {
        actorId: LEADER.id,
        targetLabel: "NLE4",
        action: "COMPUTER_INSTALL_CODE_ISSUED",
        diff: {
          installCodeExpiresAt: {
            old: null,
            new: computer?.installCodeExpiresAt?.toISOString(),
          },
        },
      },
    ]);
  });

  it("makes the previous code worthless", async () => {
    const prisma = getTestPrisma();
    await addComputer();
    const first = await issueInstallCode(prisma, "nle4", LEADER);

    const second = await issueInstallCode(prisma, "nle4", LEADER);

    expect(await redeemInstallCode(prisma, { code: first.code })).toBeNull();
    expect(
      await redeemInstallCode(prisma, { code: second.code }),
    ).toMatchObject({ computerId: "nle4" });
  });

  it("leaves the running agent's token working until the code is redeemed", async () => {
    const prisma = getTestPrisma();
    await addComputer();

    const { code } = await issueInstallCode(prisma, "nle4", LEADER);
    expect(await authenticateComputer(prisma, "nle4-token")).not.toBeNull();

    await redeemInstallCode(prisma, { code });
    expect(await authenticateComputer(prisma, "nle4-token")).toBeNull();
  });

  it("throws NotFoundError for an unknown machine", async () => {
    await expect(
      issueInstallCode(getTestPrisma(), "nope", LEADER),
    ).rejects.toThrow(NotFoundError);
  });

  it("refuses a member", async () => {
    await addComputer();

    await expect(
      issueInstallCode(getTestPrisma(), "nle4", MEMBER),
    ).rejects.toThrow(ForbiddenError);
  });
});

describe("redeemInstallCode", () => {
  beforeEach(async () => {
    await addComputer({
      tokenHash: null,
      lastSeenAt: null,
      installCodeHash: hashComputerSecret("the-code"),
      installCodeExpiresAt: new Date(Date.now() + 60_000),
    });
  });

  it("exchanges the code for a token that signs the machine in", async () => {
    const prisma = getTestPrisma();

    const enrolled = await redeemInstallCode(prisma, { code: "the-code" });

    expect(enrolled).toMatchObject({ computerId: "nle4" });
    expect(
      await authenticateComputer(prisma, enrolled?.token ?? ""),
    ).toMatchObject({ id: "nle4" });
  });

  it("works once", async () => {
    const prisma = getTestPrisma();
    await redeemInstallCode(prisma, { code: "the-code" });

    expect(await redeemInstallCode(prisma, { code: "the-code" })).toBeNull();
  });

  it("lets only one of several simultaneous calls win", async () => {
    const prisma = getTestPrisma();

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        redeemInstallCode(prisma, { code: "the-code" }),
      ),
    );

    const winners = results.filter((result) => result !== null);
    expect(winners).toHaveLength(1);
    expect(await authenticateComputer(prisma, winners[0].token)).not.toBeNull();
  });

  it("refuses an expired code", async () => {
    const prisma = getTestPrisma();
    await prisma.computer.update({
      where: { id: "nle4" },
      data: { installCodeExpiresAt: new Date(Date.now() - 1000) },
    });

    expect(await redeemInstallCode(prisma, { code: "the-code" })).toBeNull();
  });

  it("refuses an unknown code", async () => {
    expect(
      await redeemInstallCode(getTestPrisma(), { code: "another-code" }),
    ).toBeNull();
  });

  it.each([
    ["no body", null],
    ["no code", {}],
    ["a blank code", { code: "  " }],
  ])("rejects %s", async (_label, input) => {
    await expect(redeemInstallCode(getTestPrisma(), input)).rejects.toThrow(
      ValidationError,
    );
  });
});

describe("authenticateComputer", () => {
  it("finds the machine a token belongs to", async () => {
    await addComputer();

    expect(
      await authenticateComputer(getTestPrisma(), "nle4-token"),
    ).toMatchObject({ id: "nle4" });
  });

  it("knows no machine by an unknown token", async () => {
    await addComputer();

    expect(await authenticateComputer(getTestPrisma(), "other")).toBeNull();
  });
});

describe("recordComputerPing", () => {
  it("stores what the agent reported, and when", async () => {
    const before = new Date("2026-09-03T12:00:00Z");
    const computer = await addComputer({ lastSeenAt: before });

    const updated = await recordComputerPing(getTestPrisma(), computer, PING);

    expect(updated?.metadata).toEqual(PING.metadata);
    expect(updated?.lastSeenAt?.getTime()).toBeGreaterThan(before.getTime());
  });

  it("replaces the previous report", async () => {
    const computer = await addComputer({ metadata: PING.metadata });

    const updated = await recordComputerPing(getTestPrisma(), computer, {
      metadata: { cpuPercent: 90 },
    });

    expect(updated?.metadata).toEqual({ cpuPercent: 90 });
  });

  it.each([
    ["defaults metadata to an empty object", {}, {}],
    [
      "strips metadata keys the agent is not allowed to report",
      { metadata: { cpuPercent: 5, secrets: "nope" } },
      { cpuPercent: 5 },
    ],
    [
      "keeps a null loggedInUser apart from an absent one",
      { metadata: { loggedInUser: null } },
      { loggedInUser: null },
    ],
  ])("%s", async (_label, body, metadata) => {
    const computer = await addComputer();

    const updated = await recordComputerPing(getTestPrisma(), computer, body);

    expect(updated?.metadata).toEqual(metadata);
  });

  it("keeps no occupancy for a machine that is not an editing station", async () => {
    const computer = await addComputer({ kind: "OTHER" });

    const updated = await recordComputerPing(getTestPrisma(), computer, {
      metadata: { cpuPercent: 5, loggedInUser: "ingest", locked: false },
    });

    expect(updated?.metadata).toEqual({ cpuPercent: 5 });
  });

  it("writes nothing for a machine deleted since it signed in", async () => {
    const prisma = getTestPrisma();
    const computer = await addComputer();
    await deleteComputer(prisma, "nle4", LEADER);

    expect(await recordComputerPing(prisma, computer, PING)).toBeNull();
    expect(await prisma.computer.count()).toBe(0);
  });

  it("writes nothing for a machine reinstalled since it signed in", async () => {
    const prisma = getTestPrisma();
    const computer = await addComputer({ lastSeenAt: null });
    const { code } = await issueInstallCode(prisma, "nle4", LEADER);
    await redeemInstallCode(prisma, { code });

    expect(await recordComputerPing(prisma, computer, PING)).toBeNull();
    expect(await prisma.computer.findFirst()).toMatchObject({
      lastSeenAt: null,
      metadata: {},
    });
  });

  it.each([
    ["no body at all", null],
    ["a body that is not an object", "nle4"],
    ["an out-of-range percentage", { metadata: { cpuPercent: 120 } }],
    ["a non-numeric percentage", { metadata: { cpuPercent: "12" } }],
    ["a malformed address", { metadata: { ipAddresses: ["192.168.6"] } }],
  ])("rejects a ping with %s", async (_label, body) => {
    const computer = await addComputer();

    await expect(
      recordComputerPing(getTestPrisma(), computer, body),
    ).rejects.toThrow(ValidationError);
  });
});

describe("listComputers", () => {
  it("returns an empty list when there are no machines", async () => {
    expect(await listComputers(getTestPrisma())).toEqual([]);
  });

  it("orders by name, numbers by their value", async () => {
    const names = ["NLE10", "Zárt", "NLE3", "Ági"];
    for (const [index, name] of names.entries())
      await addComputer({ id: `pc${index}`, name, tokenHash: null });

    const computers = await listComputers(getTestPrisma());

    expect(computers.map((c) => c.name)).toEqual([
      "Ági",
      "NLE3",
      "NLE10",
      "Zárt",
    ]);
  });

  it("derives the status from the ping window", async () => {
    const now = new Date("2026-09-03T12:00:00Z");
    await addComputer({
      id: "nle7",
      name: "NLE7",
      kind: "OTHER",
      tokenHash: null,
      lastSeenAt: new Date("2026-09-03T11:00:00Z"),
      metadata: { cpuPercent: 3 },
    });
    await addComputer({
      lastSeenAt: new Date("2026-09-03T11:59:00Z"),
      metadata: { os: "Windows 11 Pro" },
    });

    const computers = await listComputers(getTestPrisma(), { now });

    expect(computers.map((c) => c.id)).toEqual(["nle4", "nle7"]);
    expect(computers.map((c) => c.kind)).toEqual(["EDITING", "OTHER"]);
    expect(computers[0].status).toBe("ONLINE");
    expect(computers[0].metadata).toEqual({ os: "Windows 11 Pro" });
    expect(computers[1].status).toBe("OFFLINE");
  });

  it("leaves out a machine that has never pinged unless asked", async () => {
    const prisma = getTestPrisma();
    await addComputer({ lastSeenAt: null });

    expect(await listComputers(prisma)).toEqual([]);
    expect(await listComputers(prisma, { includePending: true })).toMatchObject(
      [{ id: "nle4", status: "PENDING", lastSeenAt: null }],
    );
  });

  it("picks the addresses to show by the configured subnets", async () => {
    vi.stubEnv("COMPUTER_SUBNETS", "192.168.6.0/24");
    await addComputer({ metadata: PING.metadata });

    const [computer] = await listComputers(getTestPrisma());

    expect(computer.ipAddresses).toEqual(["192.168.6.14"]);
  });

  it("survives a row whose metadata no longer matches the schema", async () => {
    await addComputer({ metadata: "not an object" });

    const [computer] = await listComputers(getTestPrisma());

    expect(computer.metadata).toEqual({});
  });
});

describe("updateComputer", () => {
  beforeEach(async () => {
    await addComputer({ metadata: PING.metadata });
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
  it("removes the machine and writes an audit entry", async () => {
    const prisma = getTestPrisma();
    await addComputer({ name: "Négyes" });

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
    await addComputer({ name: "Négyes" });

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

    await addComputer();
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

  it("refuses an unknown machine", async () => {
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
