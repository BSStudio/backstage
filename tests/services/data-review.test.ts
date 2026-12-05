import { beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import type { Actor } from "@/lib/permissions";
import {
  confirmOwnData,
  getDataReviewOverview,
  getOwnDataReview,
  startDataReview,
} from "@/lib/services/data-review";
import { localMemberId } from "@/types";
import { getTestPrisma } from "../setup";

const ADMIN: Actor = { id: "admin-id", role: "ADMIN" };
const LEADER: Actor = { id: "leader-id", role: "LEADER" };
const MEMBER: Actor = { id: "member-id", role: "MEMBER" };
const ALUMNI: Actor = { id: "alumni-id", role: "MEMBER" };
const UNKNOWN: Actor = { id: "no-member-row", role: "MEMBER" };

beforeEach(async () => {
  await getTestPrisma().member.createMany({
    data: [
      {
        id: MEMBER.id,
        firstName: "Mira",
        lastName: "Csiszar",
        nickname: "Miri",
        email: "mira@example.com",
        mobile: "+36301234567",
        university: "BME",
        major: "Villamosmérnök",
        dormRoom: "1204",
        status: "MEMBER_CANDIDATE",
        joinedSemester: "2025/2026/1",
      },
      {
        id: ADMIN.id,
        firstName: "Adam",
        lastName: "Anna",
        email: "admin@example.com",
        status: "MEMBER",
        joinedSemester: "2023/2024/1",
      },
      {
        id: LEADER.id,
        firstName: "Lili",
        lastName: "Bodnar",
        email: "leader@example.com",
        status: "MEMBER",
        joinedSemester: "2024/2025/1",
      },
      {
        id: ALUMNI.id,
        firstName: "Olga",
        lastName: "Dobos",
        email: "alumni@example.com",
        status: "ALUMNI",
        joinedSemester: "2015/2016/1",
      },
      {
        id: "archived-id",
        firstName: "Rita",
        lastName: "Erdos",
        email: "archived@example.com",
        status: "MEMBER",
        joinedSemester: "2022/2023/1",
        archived: true,
        archivedAt: new Date(),
      },
      {
        id: localMemberId(),
        firstName: "Lajos",
        lastName: "Fekete",
        email: "local@example.com",
        status: "MEMBER",
        joinedSemester: "2022/2023/1",
      },
    ],
  });
});

describe("getDataReviewOverview", () => {
  it("rejects a member", async () => {
    await expect(
      getDataReviewOverview(getTestPrisma(), MEMBER),
    ).rejects.toThrow(ForbiddenError);
  });

  it("lists only eligible members, none pending before the first round", async () => {
    const overview = await getDataReviewOverview(getTestPrisma(), LEADER);

    expect(overview.round).toBeNull();
    expect(overview.members.map((m) => [m.id, m.pending])).toEqual([
      [ADMIN.id, false],
      [LEADER.id, false],
      [MEMBER.id, false],
    ]);
  });

  it("marks everyone who has not confirmed since the round started", async () => {
    const prisma = getTestPrisma();
    await startDataReview(prisma, ADMIN);
    await confirmOwnData(prisma, LEADER);

    const overview = await getDataReviewOverview(prisma, LEADER);

    expect(overview.round?.startedAt).toBeInstanceOf(Date);
    expect(
      overview.members.map((m) => [
        m.id,
        m.pending,
        m.dataValidatedAt !== null,
      ]),
    ).toEqual([
      [ADMIN.id, true, false],
      [LEADER.id, false, true],
      [MEMBER.id, true, false],
    ]);
  });

  it("measures against the latest round", async () => {
    const prisma = getTestPrisma();
    await startDataReview(prisma, ADMIN);
    await confirmOwnData(prisma, LEADER);
    await startDataReview(prisma, ADMIN);

    const overview = await getDataReviewOverview(prisma, LEADER);

    expect(overview.members.find((m) => m.id === LEADER.id)?.pending).toBe(
      true,
    );
  });
});

describe("startDataReview", () => {
  it("rejects a leader", async () => {
    await expect(startDataReview(getTestPrisma(), LEADER)).rejects.toThrow(
      ForbiddenError,
    );
  });

  it("records the round as an audit entry counting the eligible members", async () => {
    const prisma = getTestPrisma();

    const result = await startDataReview(prisma, ADMIN);

    expect(result.recipients).toBe(3);
    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { action: "DATA_REVIEW_STARTED" },
    });
    expect(entry.actorId).toBe(ADMIN.id);
    expect(entry.targetId).toBeNull();
    expect(entry.diff).toEqual({ members: 3 });
    expect(entry.createdAt).toEqual(result.startedAt);
  });
});

describe("getOwnDataReview", () => {
  it("is null before the first round", async () => {
    expect(await getOwnDataReview(getTestPrisma(), MEMBER)).toBeNull();
  });

  it("returns the round and the member's own data while pending", async () => {
    const prisma = getTestPrisma();
    await startDataReview(prisma, ADMIN);
    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { action: "DATA_REVIEW_STARTED" },
    });

    expect(await getOwnDataReview(prisma, MEMBER)).toEqual({
      roundId: entry.id,
      member: {
        id: MEMBER.id,
        firstName: "Mira",
        lastName: "Csiszar",
        nickname: "Miri",
        email: "mira@example.com",
        mobile: "+36301234567",
        university: "BME",
        major: "Villamosmérnök",
        dormRoom: "1204",
        avatarUrl: null,
      },
    });
  });

  it("is null once the member confirmed", async () => {
    const prisma = getTestPrisma();
    await startDataReview(prisma, ADMIN);
    await confirmOwnData(prisma, MEMBER);

    expect(await getOwnDataReview(prisma, MEMBER)).toBeNull();
  });

  it("is null for an alumnus", async () => {
    const prisma = getTestPrisma();
    await startDataReview(prisma, ADMIN);

    expect(await getOwnDataReview(prisma, ALUMNI)).toBeNull();
  });

  it("is null for a login with no member row", async () => {
    const prisma = getTestPrisma();
    await startDataReview(prisma, ADMIN);

    expect(await getOwnDataReview(prisma, UNKNOWN)).toBeNull();
  });
});

describe("confirmOwnData", () => {
  it("stamps the member and audits the first confirmation", async () => {
    const prisma = getTestPrisma();

    const { dataValidatedAt } = await confirmOwnData(prisma, MEMBER);

    const member = await prisma.member.findUniqueOrThrow({
      where: { id: MEMBER.id },
    });
    expect(member.dataValidatedAt).toEqual(dataValidatedAt);
    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { action: "DATA_VALIDATED" },
    });
    expect(entry.actorId).toBe(MEMBER.id);
    expect(entry.targetId).toBe(MEMBER.id);
    expect(entry.diff).toEqual({
      dataValidatedAt: { old: null, new: dataValidatedAt.toISOString() },
    });
  });

  it("audits the previous confirmation as the old value", async () => {
    const prisma = getTestPrisma();
    const previous = new Date("2025-12-01T09:00:00Z");
    await prisma.member.update({
      where: { id: MEMBER.id },
      data: { dataValidatedAt: previous },
    });

    await confirmOwnData(prisma, MEMBER);

    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { action: "DATA_VALIDATED" },
    });
    expect(entry.diff).toMatchObject({
      dataValidatedAt: { old: previous.toISOString() },
    });
  });

  it("refuses a login with no member row", async () => {
    await expect(confirmOwnData(getTestPrisma(), UNKNOWN)).rejects.toThrow(
      NotFoundError,
    );
  });
});
