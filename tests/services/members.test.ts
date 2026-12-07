import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockCreateAuthentikUser,
  mockOrchestrateDeactivate,
  mockOrchestrateUpdateAttributes,
  mockOrchestrateStatusChange,
  mockOrchestrateAddToGroup,
  mockOrchestrateAddToStatusGroup,
  mockOrchestrateRemoveFromGroup,
  mockOrchestrateAddToGoogleGroup,
  mockOrchestrateRemoveFromGoogleGroup,
  mockOrchestrateAddToAlumniGroup,
  mockOrchestrateReactivate,
  mockOrchestrateSyncWebsiteMember,
  mockOrchestrateCreateActiveDirectoryUser,
  mockOrchestrateSyncActiveDirectoryUser,
  mockBuildAuthentikAttributes,
  mockSendEmail,
} = vi.hoisted(() => ({
  mockCreateAuthentikUser: vi.fn(),
  mockOrchestrateDeactivate: vi.fn(),
  mockOrchestrateUpdateAttributes: vi.fn(),
  mockOrchestrateStatusChange: vi.fn(),
  mockOrchestrateAddToGroup: vi.fn(),
  mockOrchestrateAddToStatusGroup: vi.fn(),
  mockOrchestrateRemoveFromGroup: vi.fn(),
  mockOrchestrateAddToGoogleGroup: vi.fn(),
  mockOrchestrateRemoveFromGoogleGroup: vi.fn(),
  mockOrchestrateAddToAlumniGroup: vi.fn(),
  mockOrchestrateReactivate: vi.fn(),
  mockOrchestrateSyncWebsiteMember: vi.fn(),
  mockOrchestrateCreateActiveDirectoryUser: vi.fn(),
  mockOrchestrateSyncActiveDirectoryUser: vi.fn(),
  mockBuildAuthentikAttributes: vi.fn(
    (m: {
      firstName: string;
      lastName: string;
      mobile: string | null;
      avatarUrl: string | null;
    }) => {
      const attrs: Record<string, unknown> = {
        first_name: m.firstName,
        last_name: m.lastName,
      };
      if (m.mobile) attrs.mobile = m.mobile;
      if (m.avatarUrl) attrs.avatar_url = m.avatarUrl;
      return attrs;
    },
  ),
  mockSendEmail: vi.fn(),
}));

vi.mock("@/lib/sync/authentik/orchestrators", () => ({
  createAuthentikUser: mockCreateAuthentikUser,
  orchestrateDeactivate: mockOrchestrateDeactivate,
  orchestrateReactivate: mockOrchestrateReactivate,
  orchestrateUpdateAttributes: mockOrchestrateUpdateAttributes,
  orchestrateStatusChange: mockOrchestrateStatusChange,
  orchestrateAddToGroup: mockOrchestrateAddToGroup,
  orchestrateAddToStatusGroup: mockOrchestrateAddToStatusGroup,
  orchestrateRemoveFromGroup: mockOrchestrateRemoveFromGroup,
  buildAuthentikAttributes: mockBuildAuthentikAttributes,
}));

const ok = { success: true as const, result: null };

vi.mock("@/lib/sync/website/orchestrators", () => ({
  orchestrateSyncWebsiteMember: mockOrchestrateSyncWebsiteMember,
}));

vi.mock("@/lib/sync/active-directory/orchestrators", () => ({
  orchestrateCreateActiveDirectoryUser:
    mockOrchestrateCreateActiveDirectoryUser,
  orchestrateSyncActiveDirectoryUser: mockOrchestrateSyncActiveDirectoryUser,
}));

vi.mock("@/lib/email/smtp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email/smtp")>()),
  sendEmail: mockSendEmail,
}));

vi.mock("@/lib/sync/google/orchestrators", () => ({
  orchestrateAddToGoogleGroup: mockOrchestrateAddToGoogleGroup,
  orchestrateRemoveFromGoogleGroup: mockOrchestrateRemoveFromGoogleGroup,
  orchestrateAddToAlumniGroup: mockOrchestrateAddToAlumniGroup,
}));

import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Actor } from "@/lib/permissions";
import {
  archiveMember,
  assignRole,
  batchArchive,
  batchUpdateStatus,
  createMember,
  findMemberSummary,
  getMember,
  listAuthentikGroups,
  listMembers,
  reactivateMember,
  removeMemberAvatar,
  removeRole,
  updateMember,
  uploadMemberAvatar,
} from "@/lib/services/members";
import { WELCOME_EMAIL_DECLINED_REASON } from "@/lib/sync-jobs";
import { localMemberId } from "@/types";
import { stubActiveDirectoryEnv } from "../helpers";
import { getTestPrisma } from "../setup";

const ACTOR: Actor = { id: "test-actor-id", role: "LEADER" };
const ADMIN_ACTOR: Actor = { id: "test-actor-id", role: "ADMIN" };
const MEMBER_ACTOR: Actor = { id: "test-member-id", role: "MEMBER" };

const MEMBER_ID = "test-member-id";

let nextAuthentikUuid = 0;

const LEADERSHIP_UUID = "leadership-group-uuid";

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv("AUTHENTIK_GROUP_LEADERSHIP_UUID", LEADERSHIP_UUID);
  vi.stubEnv("AUTHENTIK_GROUP_CANDIDATE_CANDIDATE", "group-cc");
  vi.stubEnv("AUTHENTIK_GROUP_MEMBER", "group-m");
  nextAuthentikUuid = 0;
  mockCreateAuthentikUser.mockImplementation((data: { email: string }) => {
    nextAuthentikUuid++;
    return Promise.resolve({
      pk: nextAuthentikUuid,
      uuid: `authentik-uuid-${nextAuthentikUuid}`,
      username: data.email.split("@")[0],
      name: "Authentik User",
      email: data.email,
      is_active: true,
      path: "users",
      attributes: {},
      groups: [],
    });
  });
  mockOrchestrateDeactivate.mockResolvedValue({ success: true, result: null });
  mockOrchestrateUpdateAttributes.mockResolvedValue({
    success: true,
    result: null,
  });
  mockOrchestrateStatusChange.mockResolvedValue([]);
  mockOrchestrateAddToGroup.mockResolvedValue({ success: true, result: null });
  mockOrchestrateAddToStatusGroup.mockResolvedValue({
    success: true,
    result: null,
  });
  mockOrchestrateRemoveFromGroup.mockResolvedValue({
    success: true,
    result: null,
  });
  mockOrchestrateReactivate.mockResolvedValue({ success: true, result: null });
  mockOrchestrateAddToGoogleGroup.mockResolvedValue(ok);
  mockOrchestrateRemoveFromGoogleGroup.mockResolvedValue(ok);
  mockOrchestrateAddToAlumniGroup.mockResolvedValue(ok);
  mockOrchestrateSyncWebsiteMember.mockResolvedValue(ok);
  mockOrchestrateCreateActiveDirectoryUser.mockResolvedValue(ok);
  mockOrchestrateSyncActiveDirectoryUser.mockResolvedValue(ok);

  const prisma = getTestPrisma();

  // Actor record (needed for audit log FK)
  await prisma.member.upsert({
    where: { id: ACTOR.id },
    update: {},
    create: {
      id: ACTOR.id,
      firstName: "Leader",
      lastName: "Actor",
      email: "actor@test.com",
      joinedSemester: "2025/2026/1",
    },
  });

  // Target member for get/update/archive tests
  await prisma.member.upsert({
    where: { id: MEMBER_ID },
    update: {},
    create: {
      id: MEMBER_ID,
      firstName: "Target",
      lastName: "Member",
      email: "target@test.com",
      joinedSemester: "2025/2026/1",
    },
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

// ─── listMembers ─────────────────────────────────────────────────────────────

describe("listMembers", () => {
  it("returns non-archived members with leadershipRole by default", async () => {
    const prisma = getTestPrisma();
    const result = await listMembers(prisma);

    expect(result).toHaveLength(2);
    expect(result[0]).toHaveProperty("leadershipRole");
  });

  it("orders by status then lastName", async () => {
    const prisma = getTestPrisma();
    await prisma.member.create({
      data: {
        id: crypto.randomUUID(),
        firstName: "Péter",
        lastName: "Bálint",
        email: "balint@test.com",
        joinedSemester: "2025/2026/1",
        status: "MEMBER",
      },
    });

    const result = await listMembers(prisma);

    expect(result).toHaveLength(3);
    // MEMBER_CANDIDATE_CANDIDATE sorts before MEMBER
    expect(result[0].lastName).toBe("Actor");
    expect(result[1].lastName).toBe("Member");
    expect(result[2].lastName).toBe("Bálint");
  });

  it("excludes archived members by default", async () => {
    const prisma = getTestPrisma();
    await prisma.member.create({
      data: {
        id: crypto.randomUUID(),
        firstName: "Archived",
        lastName: "User",
        email: "archived@test.com",
        joinedSemester: "2025/2026/1",
        archived: true,
        archivedAt: new Date(),
      },
    });

    const result = await listMembers(prisma);
    expect(result).toHaveLength(2);
  });

  it("includes archived members when requested", async () => {
    const prisma = getTestPrisma();
    await prisma.member.create({
      data: {
        id: crypto.randomUUID(),
        firstName: "Archived",
        lastName: "User",
        email: "archived@test.com",
        joinedSemester: "2025/2026/1",
        archived: true,
        archivedAt: new Date(),
      },
    });

    const result = await listMembers(prisma, { includeArchived: true });
    expect(result).toHaveLength(3);
    expect(result.some((m) => m.archived)).toBe(true);
  });
});

// ─── getMember ───────────────────────────────────────────────────────────────

describe("getMember", () => {
  it("returns member with leadershipRole and timeline", async () => {
    const prisma = getTestPrisma();
    const member = await getMember(prisma, MEMBER_ID);

    expect(member).toMatchObject({
      id: MEMBER_ID,
      firstName: "Target",
      leadershipRole: null,
    });
    expect(member.timeline).toEqual([]);
  });

  it("throws NotFoundError for non-existent member", async () => {
    const prisma = getTestPrisma();
    await expect(getMember(prisma, "non-existent")).rejects.toThrow(
      NotFoundError,
    );
  });
});

// ─── findMemberSummary ───────────────────────────────────────────────────────

describe("findMemberSummary", () => {
  it("returns the member with leadershipRole and no timeline", async () => {
    const prisma = getTestPrisma();
    const member = await findMemberSummary(prisma, MEMBER_ID);

    expect(member).toMatchObject({ id: MEMBER_ID, leadershipRole: null });
    expect(member).not.toHaveProperty("timeline");
  });

  it("returns null for a member that is not there", async () => {
    const prisma = getTestPrisma();
    await expect(findMemberSummary(prisma, "non-existent")).resolves.toBeNull();
  });
});

// ─── createMember ────────────────────────────────────────────────────────────

describe("createMember", () => {
  it("creates a member with correct defaults and side effects", async () => {
    const prisma = getTestPrisma();
    const { currentSemester } = await import("@/types");

    const { member, syncErrors } = await createMember(
      prisma,
      {
        firstName: "New",
        lastName: "Member",
        email: "new@test.com",
        nickname: "Newbie",
        mobile: "+36301234567",
        university: "BME",
        major: "CS",
        dormRoom: "B101",
      },
      ACTOR,
    );

    expect(syncErrors).toEqual([]);
    expect(mockCreateAuthentikUser).toHaveBeenCalledWith({
      firstName: "New",
      lastName: "Member",
      email: "new@test.com",
      mobile: "+36301234567",
      status: "MEMBER_CANDIDATE_CANDIDATE",
    });

    // Member id should match Authentik uuid
    expect(member.id).toMatch(/^authentik-uuid-/);

    // SyncJob recorded as SUCCESS
    const syncJobs = await prisma.syncJob.findMany({
      where: { memberId: member.id, target: "AUTHENTIK" },
    });
    expect(syncJobs).toHaveLength(1);
    expect(syncJobs[0]).toMatchObject({
      operation: "CREATE_USER",
      status: "SUCCESS",
      attempts: 1,
    });

    expect(member).toMatchObject({
      firstName: "New",
      lastName: "Member",
      email: "new@test.com",
      nickname: "Newbie",
      status: "MEMBER_CANDIDATE_CANDIDATE",
      archived: false,
    });
    expect(member.joinedSemester).toBe(currentSemester());

    // Timeline entry
    const timeline = await prisma.timelineEntry.findMany({
      where: { memberId: member.id },
    });
    expect(timeline).toHaveLength(1);
    expect(timeline[0]).toMatchObject({
      action: "MEMBER_CREATED",
      status: "MEMBER_CANDIDATE_CANDIDATE",
    });

    // Audit log
    const audit = await prisma.auditLog.findMany({
      where: { targetId: member.id },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: "MEMBER_CREATED",
      actorId: ACTOR.id,
    });
  });

  it("returns the username Authentik resolved", async () => {
    const prisma = getTestPrisma();
    // Collision: Authentik hands back jkovacs2, not the derived base.
    mockCreateAuthentikUser.mockResolvedValueOnce({
      pk: 7,
      uuid: "authentik-uuid-collision",
      username: "jkovacs2",
      name: "János Kovács",
      email: "janos@test.com",
      is_active: true,
      path: "users",
      attributes: {},
      groups: [],
    });

    const { username } = await createMember(
      prisma,
      {
        firstName: "János",
        lastName: "Kovács",
        email: "janos@test.com",
        mobile: "+36301234567",
      },
      ACTOR,
    );

    expect(username).toBe("jkovacs2");
  });

  it("throws ValidationError for missing required fields", async () => {
    const prisma = getTestPrisma();
    await expect(
      createMember(prisma, { firstName: "Only" }, ACTOR),
    ).rejects.toThrow(ValidationError);
  });

  it("throws ValidationError for invalid email", async () => {
    const prisma = getTestPrisma();
    await expect(
      createMember(
        prisma,
        { firstName: "A", lastName: "B", email: "not-an-email" },
        ACTOR,
      ),
    ).rejects.toThrow(ValidationError);
  });

  it("reports a missing mobile as required", async () => {
    const prisma = getTestPrisma();
    const error = await createMember(
      prisma,
      { firstName: "A", lastName: "B", email: "a@test.com" },
      ACTOR,
    ).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).details).toMatchObject({
      properties: {
        mobile: { errors: ["A telefonszám megadása kötelező"] },
      },
    });
  });

  it("rejects a mobile with no country code", async () => {
    const prisma = getTestPrisma();
    const error = await createMember(
      prisma,
      {
        firstName: "A",
        lastName: "B",
        email: "a@test.com",
        mobile: "06301234567",
      },
      ACTOR,
    ).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).details).toMatchObject({
      properties: {
        mobile: {
          errors: [
            "A telefonszámot nemzetközi formátumban, országhívószámmal kell megadni (például +36301234567)",
          ],
        },
      },
    });
    expect(mockCreateAuthentikUser).not.toHaveBeenCalled();
  });

  it("keeps a foreign number and strips its separators", async () => {
    const prisma = getTestPrisma();
    const { member } = await createMember(
      prisma,
      {
        firstName: "Zuzana",
        lastName: "Nováková",
        email: "zuzana@test.com",
        mobile: "+421 903/123-456",
      },
      ACTOR,
    );

    expect(member.mobile).toBe("+421903123456");
    expect(mockCreateAuthentikUser.mock.calls[0][0]).toMatchObject({
      mobile: "+421903123456",
    });
  });

  it("reports an empty email as missing rather than malformed", async () => {
    const prisma = getTestPrisma();
    const error = await createMember(
      prisma,
      { firstName: "A", lastName: "B", email: "" },
      ACTOR,
    ).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).details).toMatchObject({
      properties: { email: { errors: ["Az email cím megadása kötelező"] } },
    });
  });

  it("trims whitespace around the email instead of rejecting it", async () => {
    const prisma = getTestPrisma();
    const { member } = await createMember(
      prisma,
      {
        firstName: "A",
        lastName: "B",
        email: "  padded@test.com  ",
        mobile: "+36301234567",
      },
      ACTOR,
    );

    expect(member.email).toBe("padded@test.com");
  });

  it("reports a whitespace-only email as missing", async () => {
    const prisma = getTestPrisma();
    const error = await createMember(
      prisma,
      { firstName: "A", lastName: "B", email: "   " },
      ACTOR,
    ).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).details).toMatchObject({
      properties: { email: { errors: ["Az email cím megadása kötelező"] } },
    });
  });

  it("throws ValidationError for empty firstName", async () => {
    const prisma = getTestPrisma();
    await expect(
      createMember(
        prisma,
        { firstName: "", lastName: "B", email: "a@b.com" },
        ACTOR,
      ),
    ).rejects.toThrow(ValidationError);
  });

  it("refuses a duplicate email before touching Authentik", async () => {
    const prisma = getTestPrisma();
    await expect(
      createMember(
        prisma,
        {
          firstName: "Another",
          lastName: "Target",
          email: "target@test.com",
          mobile: "+36301234567",
        },
        ACTOR,
      ),
    ).rejects.toMatchObject({
      name: "ValidationError",
      details: { email: "Ezzel az email címmel már van tag" },
      userMessage: "Ezzel az email címmel már van tag",
    });

    expect(mockCreateAuthentikUser).not.toHaveBeenCalled();
  });

  it("refuses a duplicate email in different letter case", async () => {
    const prisma = getTestPrisma();
    await expect(
      createMember(
        prisma,
        {
          firstName: "Another",
          lastName: "Target",
          email: "Target@Test.com",
          mobile: "+36301234567",
        },
        ACTOR,
      ),
    ).rejects.toMatchObject({
      name: "ValidationError",
      details: { email: "Ezzel az email címmel már van tag" },
    });

    expect(mockCreateAuthentikUser).not.toHaveBeenCalled();
  });

  it("stores null for empty optional fields", async () => {
    const prisma = getTestPrisma();
    const { member } = await createMember(
      prisma,
      {
        firstName: "Minimal",
        lastName: "User",
        email: "minimal@test.com",
        nickname: "",
        mobile: "+36301234567",
        university: "",
        major: "",
        dormRoom: "",
      },
      ACTOR,
    );

    expect(member.nickname).toBeNull();
    expect(member.university).toBeNull();
    expect(member.major).toBeNull();
    expect(member.dormRoom).toBeNull();
  });

  it("ignores unknown fields in input", async () => {
    const prisma = getTestPrisma();
    const { member } = await createMember(
      prisma,
      {
        firstName: "Test",
        lastName: "User",
        email: "extra@test.com",
        mobile: "+36301234567",
        unknownField: "should be ignored",
      },
      ACTOR,
    );

    expect(member).not.toHaveProperty("unknownField");
  });

  it("adds the new member to the Google Group", async () => {
    const prisma = getTestPrisma();
    const { syncErrors } = await createMember(
      prisma,
      {
        firstName: "New",
        lastName: "Member",
        email: "new@test.com",
        mobile: "+36301234567",
      },
      ACTOR,
    );

    expect(syncErrors).toEqual([]);
    expect(mockOrchestrateAddToGoogleGroup).toHaveBeenCalledTimes(1);
    const [, memberId, email] = mockOrchestrateAddToGoogleGroup.mock.calls[0];
    expect(memberId).toMatch(/^authentik-uuid-/);
    expect(email).toBe("new@test.com");
  });

  it("returns a syncError when the Google Group add fails", async () => {
    const prisma = getTestPrisma();
    mockOrchestrateAddToGoogleGroup.mockResolvedValueOnce({
      success: false,
      error: "Google API error: Permission denied",
    });

    const { member, syncErrors } = await createMember(
      prisma,
      {
        firstName: "New",
        lastName: "Member",
        email: "new@test.com",
        mobile: "+36301234567",
      },
      ACTOR,
    );

    expect(syncErrors).toEqual(["Google API error: Permission denied"]);
    expect(member.id).toMatch(/^authentik-uuid-/);
  });

  describe("welcome letter", () => {
    const INPUT = {
      firstName: "New",
      lastName: "Member",
      email: "new@test.com",
      mobile: "+36301234567",
    };

    function emailJob(memberId: string) {
      return getTestPrisma().syncJob.findFirst({
        where: { memberId, target: "EMAIL" },
      });
    }

    beforeEach(() => {
      vi.stubEnv("SMTP_HOST", "smtp.example.hu");
      vi.stubEnv("SMTP_FROM", "BSS <noreply@example.hu>");
      vi.stubEnv("APP_URL", "https://backstage.example.hu");
      vi.stubEnv("AUTHENTIK_URL", "https://login.example.hu");
      mockSendEmail.mockResolvedValue({
        messageId: "<abc@example.hu>",
        response: "250 2.0.0 OK",
      });
    });

    it("sends the welcome letter by default", async () => {
      const { welcomeEmail } = await createMember(
        getTestPrisma(),
        INPUT,
        ACTOR,
      );

      expect(welcomeEmail).toBe("sent");
      expect(mockSendEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to: "new@test.com" }),
      );
    });

    it("records a declined letter as skipped", async () => {
      const { member, welcomeEmail } = await createMember(
        getTestPrisma(),
        { ...INPUT, sendWelcomeEmail: false },
        ACTOR,
      );

      expect(welcomeEmail).toBe("skipped");
      expect(await emailJob(member.id)).toMatchObject({
        status: "SKIPPED",
        result: { reason: WELCOME_EMAIL_DECLINED_REASON },
      });
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("rejects a sendWelcomeEmail that is not a boolean", async () => {
      await expect(
        createMember(
          getTestPrisma(),
          { ...INPUT, sendWelcomeEmail: "false" },
          ACTOR,
        ),
      ).rejects.toThrow(ValidationError);
      expect(mockCreateAuthentikUser).not.toHaveBeenCalled();
    });

    it("keeps the choice out of the member's audit snapshot", async () => {
      const { member } = await createMember(
        getTestPrisma(),
        { ...INPUT, sendWelcomeEmail: false },
        ACTOR,
      );

      const audit = await getTestPrisma().auditLog.findFirstOrThrow({
        where: { targetId: member.id },
      });
      expect(audit.diff).toEqual({
        created: expect.not.objectContaining({ sendWelcomeEmail: false }),
      });
    });

    it("holds the letter when the Active Directory create fails", async () => {
      stubActiveDirectoryEnv();
      mockOrchestrateCreateActiveDirectoryUser.mockImplementation(
        async (prisma, memberId: string) => {
          // Lands after a letter running alongside would have checked, so only running the
          // letter afterwards keeps it held.
          await new Promise((resolve) => setTimeout(resolve, 50));
          await prisma.syncJob.create({
            data: {
              target: "ACTIVE_DIRECTORY",
              operation: "CREATE_USER",
              memberId,
              payload: {},
              status: "FAILED",
              result: { error: "Active Directory error: unwilling" },
            },
          });
          return { success: false, error: "Active Directory error: unwilling" };
        },
      );

      const { member, welcomeEmail, syncErrors } = await createMember(
        getTestPrisma(),
        INPUT,
        ACTOR,
      );

      expect(welcomeEmail).toBe("failed");
      expect(mockSendEmail).not.toHaveBeenCalled();
      expect(syncErrors).toEqual([
        "Active Directory error: unwilling",
        expect.stringContaining("Authentik and Active Directory"),
      ]);
      expect(await emailJob(member.id)).toMatchObject({ status: "FAILED" });
    });
  });
});

// ─── updateMember ────────────────────────────────────────────────────────────

describe("updateMember", () => {
  it("throws NotFoundError for non-existent member", async () => {
    const prisma = getTestPrisma();
    await expect(
      updateMember(prisma, "non-existent", { firstName: "New" }, ACTOR),
    ).rejects.toThrow(NotFoundError);
  });

  it("throws ForbiddenError when member tries to edit another member", async () => {
    const prisma = getTestPrisma();
    await expect(
      updateMember(
        prisma,
        MEMBER_ID,
        { nickname: "Hacker" },
        {
          ...MEMBER_ACTOR,
          id: ACTOR.id,
          role: "MEMBER",
        },
      ),
    ).rejects.toThrow(ForbiddenError);
  });

  it("allows member to edit themselves", async () => {
    const prisma = getTestPrisma();
    const { member: updated } = await updateMember(
      prisma,
      MEMBER_ID,
      { nickname: "Self" },
      MEMBER_ACTOR,
    );

    expect(updated.nickname).toBe("Self");

    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: "MEMBER_UPDATED",
      actorId: MEMBER_ID,
      diff: { nickname: { old: null, new: "Self" } },
    });
  });

  it("allows leader to edit any member", async () => {
    const prisma = getTestPrisma();
    const { member: updated } = await updateMember(
      prisma,
      MEMBER_ID,
      { university: "BME", major: "VIK" },
      ACTOR,
    );

    expect(updated.university).toBe("BME");
    expect(updated.major).toBe("VIK");
  });

  it("allows admin to edit any member", async () => {
    const prisma = getTestPrisma();
    const { member: updated } = await updateMember(
      prisma,
      MEMBER_ID,
      { nickname: "Admin Edit" },
      ADMIN_ACTOR,
    );

    expect(updated.nickname).toBe("Admin Edit");
  });

  it("clears a field by setting it to null when an empty string is sent", async () => {
    const prisma = getTestPrisma();

    // First set a value
    await updateMember(prisma, MEMBER_ID, { dormRoom: "A301" }, ACTOR);
    const before = await prisma.member.findUnique({ where: { id: MEMBER_ID } });
    expect(before?.dormRoom).toBe("A301");

    // Then clear it by sending an empty string
    const { member: updated } = await updateMember(
      prisma,
      MEMBER_ID,
      { dormRoom: "" },
      ACTOR,
    );

    expect(updated.dormRoom).toBeNull();

    // Verify DB
    const after = await prisma.member.findUnique({ where: { id: MEMBER_ID } });
    expect(after?.dormRoom).toBeNull();
  });

  it("clears multiple optional fields at once", async () => {
    const prisma = getTestPrisma();

    await updateMember(
      prisma,
      MEMBER_ID,
      { nickname: "Test", university: "BME", major: "VIK" },
      ACTOR,
    );

    const { member: updated } = await updateMember(
      prisma,
      MEMBER_ID,
      { nickname: "", university: "", major: "" },
      ACTOR,
    );

    expect(updated.nickname).toBeNull();
    expect(updated.university).toBeNull();
    expect(updated.major).toBeNull();
  });

  it("returns unchanged member when no fields differ", async () => {
    const prisma = getTestPrisma();
    const { member: result } = await updateMember(
      prisma,
      MEMBER_ID,
      { firstName: "Target" },
      ACTOR,
    );

    expect(result.firstName).toBe("Target");

    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(0);
  });

  it("throws ValidationError for invalid data", async () => {
    const prisma = getTestPrisma();
    await expect(
      updateMember(prisma, MEMBER_ID, { email: "not-an-email" }, ACTOR),
    ).rejects.toThrow(ValidationError);
  });

  // ─── Email changes ──────────────────────────────────────────────────────────

  it("throws ForbiddenError when member tries to change their email", async () => {
    const prisma = getTestPrisma();
    await expect(
      updateMember(
        prisma,
        MEMBER_ID,
        { email: "attacker@test.com" },
        MEMBER_ACTOR,
      ),
    ).rejects.toThrow(ForbiddenError);
  });

  it("lets a member submit their unchanged email alongside other fields", async () => {
    const prisma = getTestPrisma();
    const { member: updated } = await updateMember(
      prisma,
      MEMBER_ID,
      { email: "target@test.com", nickname: "Self" },
      MEMBER_ACTOR,
    );

    expect(updated.email).toBe("target@test.com");
    expect(updated.nickname).toBe("Self");
  });

  it("allows leader to change the email", async () => {
    const prisma = getTestPrisma();
    const { member: updated } = await updateMember(
      prisma,
      MEMBER_ID,
      { email: "moved@test.com" },
      ACTOR,
    );

    expect(updated.email).toBe("moved@test.com");
  });

  it("refuses an email another member holds", async () => {
    const prisma = getTestPrisma();
    await expect(
      updateMember(prisma, MEMBER_ID, { email: "actor@test.com" }, ACTOR),
    ).rejects.toMatchObject({
      name: "ValidationError",
      details: { email: "Ezzel az email címmel már van tag" },
      userMessage: "Ezzel az email címmel már van tag",
    });
  });

  it("refuses an email another member holds in different letter case", async () => {
    const prisma = getTestPrisma();
    await expect(
      updateMember(prisma, MEMBER_ID, { email: "Actor@Test.com" }, ACTOR),
    ).rejects.toMatchObject({
      name: "ValidationError",
      details: { email: "Ezzel az email címmel már van tag" },
    });
  });

  it("does not read an underscore in an email as a wildcard", async () => {
    const prisma = getTestPrisma();

    const { member } = await updateMember(
      prisma,
      MEMBER_ID,
      { email: "act_r@test.com" },
      ACTOR,
    );

    expect(member.email).toBe("act_r@test.com");
    await expect(
      updateMember(prisma, ACTOR.id, { email: "ACT_R@test.com" }, ACTOR),
    ).rejects.toThrow(ValidationError);
  });

  it("refuses an email an archived member holds", async () => {
    const prisma = getTestPrisma();
    await prisma.member.create({
      data: {
        id: "archived-member-id",
        firstName: "Gone",
        lastName: "Member",
        email: "gone@test.com",
        joinedSemester: "2025/2026/1",
        archived: true,
      },
    });

    await expect(
      updateMember(prisma, MEMBER_ID, { email: "gone@test.com" }, ACTOR),
    ).rejects.toMatchObject({
      name: "ValidationError",
      details: { email: "Ezzel az email címmel már van tag" },
    });
  });

  it("lets a leader change only the letter case of an email", async () => {
    const prisma = getTestPrisma();
    const { member: updated } = await updateMember(
      prisma,
      MEMBER_ID,
      { email: "Target@test.com" },
      ACTOR,
    );

    expect(updated.email).toBe("Target@test.com");
  });

  it("tells the old address when a leader changes the email", async () => {
    vi.stubEnv("SMTP_HOST", "smtp.example.hu");
    vi.stubEnv("SMTP_FROM", "BSS <noreply@example.hu>");
    const prisma = getTestPrisma();

    await updateMember(prisma, MEMBER_ID, { email: "moved@test.com" }, ACTOR);

    expect(mockSendEmail).toHaveBeenCalledOnce();
    const [letter] = mockSendEmail.mock.calls[0];
    expect(letter.to).toBe("target@test.com");
    expect(letter.html).toContain("moved@test.com");
  });

  it("sends no notice when the email stays the same", async () => {
    vi.stubEnv("SMTP_HOST", "smtp.example.hu");
    vi.stubEnv("SMTP_FROM", "BSS <noreply@example.hu>");
    const prisma = getTestPrisma();

    await updateMember(prisma, MEMBER_ID, { nickname: "Same" }, ACTOR);

    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("changes the email without a notice when the relay is unconfigured", async () => {
    vi.stubEnv("SMTP_HOST", "");
    const prisma = getTestPrisma();

    const { member } = await updateMember(
      prisma,
      MEMBER_ID,
      { email: "moved@test.com" },
      ACTOR,
    );

    expect(member.email).toBe("moved@test.com");
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it.each([
    ["an archived member", "archived-member-id", true],
    ["a member with no account", localMemberId(), false],
  ])("sends no notice to %s", async (_, id, archived) => {
    vi.stubEnv("SMTP_HOST", "smtp.example.hu");
    vi.stubEnv("SMTP_FROM", "BSS <noreply@example.hu>");
    const prisma = getTestPrisma();
    await prisma.member.create({
      data: {
        id,
        firstName: "No",
        lastName: "Login",
        email: "nologin@test.com",
        joinedSemester: "2025/2026/1",
        archived,
      },
    });

    await updateMember(prisma, id, { email: "moved@test.com" }, ACTOR);

    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  // ─── Status changes ─────────────────────────────────────────────────────────

  it("throws ForbiddenError when member tries to change status", async () => {
    const prisma = getTestPrisma();
    await expect(
      updateMember(
        prisma,
        MEMBER_ID,
        { status: "MEMBER_CANDIDATE" },
        MEMBER_ACTOR,
      ),
    ).rejects.toThrow(ForbiddenError);
  });

  it("allows leader to change status with timeline entry", async () => {
    const prisma = getTestPrisma();
    const { member: updated } = await updateMember(
      prisma,
      MEMBER_ID,
      { status: "MEMBER_CANDIDATE" },
      ACTOR,
    );

    expect(updated.status).toBe("MEMBER_CANDIDATE");

    const timeline = await prisma.timelineEntry.findMany({
      where: { memberId: MEMBER_ID },
    });
    expect(timeline).toHaveLength(1);
    expect(timeline[0]).toMatchObject({
      action: "STATUS_CHANGED",
      status: "MEMBER_CANDIDATE",
    });

    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: "STATUS_CHANGED",
      actorId: ACTOR.id,
      diff: {
        status: { old: "MEMBER_CANDIDATE_CANDIDATE", new: "MEMBER_CANDIDATE" },
      },
    });
  });

  it("allows admin to change status", async () => {
    const prisma = getTestPrisma();
    const { member: updated } = await updateMember(
      prisma,
      MEMBER_ID,
      { status: "MEMBER" },
      ADMIN_ACTOR,
    );

    expect(updated.status).toBe("MEMBER");
  });

  it("creates separate audit entries for status change and field update", async () => {
    const prisma = getTestPrisma();
    await updateMember(
      prisma,
      MEMBER_ID,
      { status: "MEMBER_CANDIDATE", nickname: "Promoted" },
      ACTOR,
    );

    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
      orderBy: { createdAt: "asc" },
    });

    expect(audit).toHaveLength(2);
    expect(audit[0]).toMatchObject({
      action: "STATUS_CHANGED",
      diff: {
        status: { old: "MEMBER_CANDIDATE_CANDIDATE", new: "MEMBER_CANDIDATE" },
      },
    });
    expect(audit[1]).toMatchObject({
      action: "MEMBER_UPDATED",
      diff: { nickname: { old: null, new: "Promoted" } },
    });
  });

  it("does not create timeline entry for non-status updates", async () => {
    const prisma = getTestPrisma();
    await updateMember(prisma, MEMBER_ID, { nickname: "Updated" }, ACTOR);

    const timeline = await prisma.timelineEntry.findMany({
      where: { memberId: MEMBER_ID },
    });
    expect(timeline).toHaveLength(0);
  });

  it("calls orchestrateUpdateAttributes when an Authentik-synced field changes", async () => {
    const prisma = getTestPrisma();
    await updateMember(
      prisma,
      MEMBER_ID,
      { firstName: "Updated", mobile: "+36301111111" },
      ACTOR,
    );

    expect(mockOrchestrateUpdateAttributes).toHaveBeenCalledTimes(1);
    const args = mockOrchestrateUpdateAttributes.mock.calls[0];
    expect(args[1]).toBe(MEMBER_ID);
    expect(args[2]).toEqual({
      name: "Updated Member",
      email: "target@test.com",
      attributes: {
        first_name: "Updated",
        last_name: "Member",
        mobile: "+36301111111",
      },
    });
    expect(mockOrchestrateStatusChange).not.toHaveBeenCalled();
  });

  it("includes avatar_url in attributes when member has one", async () => {
    const prisma = getTestPrisma();
    await prisma.member.update({
      where: { id: MEMBER_ID },
      data: { avatarUrl: "/avatars/target-square.webp" },
    });

    await updateMember(prisma, MEMBER_ID, { firstName: "Renamed" }, ACTOR);

    expect(mockOrchestrateUpdateAttributes).toHaveBeenCalledTimes(1);
    const args = mockOrchestrateUpdateAttributes.mock.calls[0];
    expect(args[2].attributes).toEqual({
      first_name: "Renamed",
      last_name: "Member",
      avatar_url: "/avatars/target-square.webp",
    });
  });

  it("does not call orchestrateUpdateAttributes when only non-synced fields change", async () => {
    const prisma = getTestPrisma();
    await updateMember(
      prisma,
      MEMBER_ID,
      { nickname: "Nicknamed", university: "BME" },
      ACTOR,
    );

    expect(mockOrchestrateUpdateAttributes).not.toHaveBeenCalled();
  });

  it("calls orchestrateStatusChange on status change", async () => {
    const prisma = getTestPrisma();
    await updateMember(prisma, MEMBER_ID, { status: "MEMBER" }, ACTOR);

    expect(mockOrchestrateStatusChange).toHaveBeenCalledTimes(1);
    const args = mockOrchestrateStatusChange.mock.calls[0];
    expect(args[1]).toBe(MEMBER_ID);
    expect(args[2]).toBe("MEMBER_CANDIDATE_CANDIDATE");
    expect(args[3]).toBe("MEMBER");
  });

  it("collects syncErrors from failed orchestrators", async () => {
    const prisma = getTestPrisma();
    mockOrchestrateUpdateAttributes.mockResolvedValueOnce({
      success: false,
      error: "attr sync failed",
    });
    mockOrchestrateStatusChange.mockResolvedValueOnce([
      { success: false, error: "remove group failed" },
      { success: true, result: null },
    ]);

    const result = await updateMember(
      prisma,
      MEMBER_ID,
      { firstName: "X", status: "MEMBER" },
      ACTOR,
    );

    expect(result.syncErrors).toEqual([
      "attr sync failed",
      "remove group failed",
    ]);
  });

  it("refuses to clear the mobile of a member with an Authentik account", async () => {
    const prisma = getTestPrisma();
    const error = await updateMember(
      prisma,
      MEMBER_ID,
      { mobile: "" },
      ACTOR,
    ).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).details).toMatchObject({
      properties: {
        mobile: { errors: ["A telefonszám megadása kötelező"] },
      },
    });
  });

  it("clears the mobile of a member with no Authentik account", async () => {
    const prisma = getTestPrisma();
    const id = localMemberId();
    await prisma.member.create({
      data: {
        id,
        firstName: "Helyi",
        lastName: "Tag",
        email: "helyi@test.com",
        mobile: "+36301234567",
        joinedSemester: "2025/2026/1",
      },
    });

    const { member } = await updateMember(prisma, id, { mobile: "" }, ACTOR);

    expect(member.mobile).toBeNull();
  });

  it("normalises the separators out of an updated mobile", async () => {
    const prisma = getTestPrisma();
    const { member } = await updateMember(
      prisma,
      MEMBER_ID,
      { mobile: "+421 903 123 456" },
      ACTOR,
    );

    expect(member.mobile).toBe("+421903123456");
  });

  it("rejects a mobile with no country code", async () => {
    const prisma = getTestPrisma();
    const error = await updateMember(
      prisma,
      MEMBER_ID,
      { mobile: "06301234567" },
      ACTOR,
    ).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).details).toMatchObject({
      properties: {
        mobile: {
          errors: [
            "A telefonszámot nemzetközi formátumban, országhívószámmal kell megadni (például +36301234567)",
          ],
        },
      },
    });
  });
});

// ─── archiveMember ───────────────────────────────────────────────────────────

describe("alumni list", () => {
  it("adds the member when the status becomes alumni", async () => {
    const prisma = getTestPrisma();
    await updateMember(prisma, MEMBER_ID, { status: "ALUMNI" }, ACTOR);

    expect(mockOrchestrateAddToAlumniGroup).toHaveBeenCalledTimes(1);
    const [, memberId, email] = mockOrchestrateAddToAlumniGroup.mock.calls[0];
    expect(memberId).toBe(MEMBER_ID);
    expect(email).toBe("target@test.com");
  });

  it("adds the member for the active alumni status too", async () => {
    const prisma = getTestPrisma();
    await updateMember(prisma, MEMBER_ID, { status: "ACTIVE_ALUMNI" }, ACTOR);

    expect(mockOrchestrateAddToAlumniGroup).toHaveBeenCalledTimes(1);
  });

  it("does not add again when moving between the two alumni statuses", async () => {
    const prisma = getTestPrisma();
    await prisma.member.update({
      where: { id: MEMBER_ID },
      data: { status: "ACTIVE_ALUMNI" },
    });

    await updateMember(prisma, MEMBER_ID, { status: "ALUMNI" }, ACTOR);

    expect(mockOrchestrateAddToAlumniGroup).not.toHaveBeenCalled();
  });

  it("leaves the alumni list alone for any other status change", async () => {
    const prisma = getTestPrisma();
    await updateMember(prisma, MEMBER_ID, { status: "MEMBER" }, ACTOR);

    expect(mockOrchestrateAddToAlumniGroup).not.toHaveBeenCalled();
  });

  it("returns a syncError when the alumni add fails", async () => {
    const prisma = getTestPrisma();
    mockOrchestrateAddToAlumniGroup.mockResolvedValueOnce({
      success: false,
      error: "Google API error: Permission denied",
    });

    const { syncErrors } = await updateMember(
      prisma,
      MEMBER_ID,
      { status: "ALUMNI" },
      ACTOR,
    );

    expect(syncErrors).toContain("Google API error: Permission denied");
  });

  it("adds every member promoted to alumni in a batch", async () => {
    const prisma = getTestPrisma();
    const id2 = crypto.randomUUID();
    await prisma.member.create({
      data: {
        id: id2,
        firstName: "Second",
        lastName: "Target",
        email: "second@test.com",
        joinedSemester: "2025/2026/1",
        status: "ALUMNI",
      },
    });

    await batchUpdateStatus(prisma, [MEMBER_ID, id2], "ALUMNI", ACTOR);

    // id2 is already an alumnus, so only the promoted member is added
    expect(mockOrchestrateAddToAlumniGroup).toHaveBeenCalledTimes(1);
    expect(mockOrchestrateAddToAlumniGroup.mock.calls[0][1]).toBe(MEMBER_ID);
  });
});

// ─── archiveMember ──────────────────────────────────────────────────────────

describe("archiveMember", () => {
  it("throws NotFoundError for non-existent member", async () => {
    const prisma = getTestPrisma();
    await expect(archiveMember(prisma, "non-existent", ACTOR)).rejects.toThrow(
      NotFoundError,
    );
  });

  it("archives member with timeline and audit log", async () => {
    const prisma = getTestPrisma();
    const result = await archiveMember(prisma, MEMBER_ID, ACTOR);

    expect(result.syncErrors).toEqual([]);
    expect(mockOrchestrateDeactivate).toHaveBeenCalledTimes(1);
    expect(mockOrchestrateDeactivate.mock.calls[0][1]).toBe(MEMBER_ID);

    const member = await prisma.member.findUnique({
      where: { id: MEMBER_ID },
    });
    expect(member?.archived).toBe(true);
    expect(member?.archivedAt).toBeDefined();

    const timeline = await prisma.timelineEntry.findMany({
      where: { memberId: MEMBER_ID },
    });
    expect(timeline).toHaveLength(1);
    expect(timeline[0].action).toBe("MEMBER_ARCHIVED");

    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: "MEMBER_ARCHIVED",
      actorId: ACTOR.id,
      diff: { archived: { old: false, new: true } },
    });
  });

  it("leaves an already archived member alone", async () => {
    const prisma = getTestPrisma();
    await archiveMember(prisma, MEMBER_ID, ACTOR);
    const first = await prisma.member.findUnique({ where: { id: MEMBER_ID } });
    vi.clearAllMocks();

    const result = await archiveMember(prisma, MEMBER_ID, ACTOR);

    expect(result.syncErrors).toEqual([]);
    expect(mockOrchestrateDeactivate).not.toHaveBeenCalled();
    expect(mockOrchestrateSyncWebsiteMember).not.toHaveBeenCalled();

    const member = await prisma.member.findUnique({ where: { id: MEMBER_ID } });
    expect(member?.archivedAt).toEqual(first?.archivedAt);
    expect(await prisma.timelineEntry.count()).toBe(1);
    expect(await prisma.auditLog.count()).toBe(1);
  });

  it("still removes an already archived member from the Google Group", async () => {
    const prisma = getTestPrisma();
    await archiveMember(prisma, MEMBER_ID, ACTOR);
    vi.clearAllMocks();

    const result = await archiveMember(prisma, MEMBER_ID, ACTOR, {
      removeFromGoogleGroup: true,
    });

    expect(result.syncErrors).toEqual([]);
    expect(mockOrchestrateRemoveFromGoogleGroup).toHaveBeenCalledTimes(1);
    expect(mockOrchestrateDeactivate).not.toHaveBeenCalled();
    expect(await prisma.auditLog.count()).toBe(1);
  });

  it("ends the leadership position and takes back its groups", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "Főszerkesztő",
        authentikGroupIds: ["role-group-uuid"],
      },
    });

    await archiveMember(prisma, MEMBER_ID, ACTOR);

    expect(
      await prisma.leadershipRole.findUnique({
        where: { memberId: MEMBER_ID },
      }),
    ).toBeNull();
    expect(mockOrchestrateRemoveFromGroup.mock.calls.map((c) => c[2])).toEqual([
      LEADERSHIP_UUID,
      "role-group-uuid",
    ]);

    const timeline = await prisma.timelineEntry.findMany({
      where: { memberId: MEMBER_ID },
      orderBy: { createdAt: "asc" },
    });
    expect(timeline.map((t) => t.action)).toEqual([
      "MEMBER_ARCHIVED",
      "ROLE_REMOVED",
    ]);
  });

  it("leaves a member without a position alone", async () => {
    const prisma = getTestPrisma();

    await archiveMember(prisma, MEMBER_ID, ACTOR);

    expect(mockOrchestrateRemoveFromGroup).not.toHaveBeenCalled();
    const timeline = await prisma.timelineEntry.findMany({
      where: { memberId: MEMBER_ID },
    });
    expect(timeline.map((t) => t.action)).toEqual(["MEMBER_ARCHIVED"]);
  });

  it("reports a failed role-group removal as a syncError", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "Főszerkesztő",
        authentikGroupIds: [],
      },
    });
    mockOrchestrateRemoveFromGroup.mockResolvedValueOnce({
      success: false,
      error: "Authentik unreachable",
    });

    const result = await archiveMember(prisma, MEMBER_ID, ACTOR);

    expect(result.syncErrors).toContain("Authentik unreachable");
  });

  it("still deactivates when ending the position throws", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "Főszerkesztő",
        authentikGroupIds: [],
      },
    });
    vi.stubEnv("AUTHENTIK_GROUP_LEADERSHIP_UUID", "");

    const result = await archiveMember(prisma, MEMBER_ID, ACTOR);

    expect(result.syncErrors).toEqual([
      "a pozíció megszüntetése nem sikerült: Missing Authentik group UUID for Leadership",
    ]);
    expect(mockOrchestrateDeactivate).toHaveBeenCalledTimes(1);
  });

  it("names a thrown non-Error in the position failure", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "Főszerkesztő",
        authentikGroupIds: [],
      },
    });
    mockOrchestrateRemoveFromGroup.mockRejectedValueOnce(
      "kapcsolat megszakadt",
    );

    const result = await archiveMember(prisma, MEMBER_ID, ACTOR);

    expect(result.syncErrors).toContain(
      "a pozíció megszüntetése nem sikerült: kapcsolat megszakadt",
    );
  });

  it("returns syncErrors when Authentik deactivation fails", async () => {
    const prisma = getTestPrisma();
    mockOrchestrateDeactivate.mockResolvedValueOnce({
      success: false,
      error: "Authentik unreachable",
    });

    const result = await archiveMember(prisma, MEMBER_ID, ACTOR);

    expect(result.syncErrors).toEqual(["Authentik unreachable"]);
    // DB write still happened
    const member = await prisma.member.findUnique({
      where: { id: MEMBER_ID },
    });
    expect(member?.archived).toBe(true);
  });

  it("returns syncErrors from every target that failed", async () => {
    const prisma = getTestPrisma();
    mockOrchestrateDeactivate.mockResolvedValueOnce({
      success: false,
      error: "Authentik unreachable",
    });
    mockOrchestrateSyncWebsiteMember.mockResolvedValueOnce({
      success: false,
      error: "Website webhook error: HTTP 500",
    });

    const result = await archiveMember(prisma, MEMBER_ID, ACTOR);

    expect(result.syncErrors).toEqual([
      "Authentik unreachable",
      "Website webhook error: HTTP 500",
    ]);
  });

  it("leaves the Google Group alone unless asked", async () => {
    const prisma = getTestPrisma();
    await archiveMember(prisma, MEMBER_ID, ACTOR);

    expect(mockOrchestrateRemoveFromGoogleGroup).not.toHaveBeenCalled();
  });

  it("removes the member from the Google Group when asked", async () => {
    const prisma = getTestPrisma();
    await archiveMember(prisma, MEMBER_ID, ACTOR, {
      removeFromGoogleGroup: true,
    });

    expect(mockOrchestrateRemoveFromGoogleGroup).toHaveBeenCalledTimes(1);
    const [, memberId, email] =
      mockOrchestrateRemoveFromGoogleGroup.mock.calls[0];
    expect(memberId).toBe(MEMBER_ID);
    expect(email).toBe("target@test.com");
  });

  it("returns a syncError when the Google Group removal fails", async () => {
    const prisma = getTestPrisma();
    mockOrchestrateRemoveFromGoogleGroup.mockResolvedValueOnce({
      success: false,
      error: "Google API error: Backend error",
    });

    const result = await archiveMember(prisma, MEMBER_ID, ACTOR, {
      removeFromGoogleGroup: true,
    });

    expect(result.syncErrors).toEqual(["Google API error: Backend error"]);
  });
});

// ─── reactivateMember ───────────────────────────────────────────────────────

describe("reactivateMember", () => {
  async function archived() {
    const prisma = getTestPrisma();
    await archiveMember(prisma, MEMBER_ID, ACTOR);
    vi.clearAllMocks();
    mockOrchestrateReactivate.mockResolvedValue({
      success: true,
      result: null,
    });
    mockOrchestrateAddToStatusGroup.mockResolvedValue({
      success: true,
      result: null,
    });
    return prisma;
  }

  it("throws NotFoundError for non-existent member", async () => {
    await expect(
      reactivateMember(getTestPrisma(), "non-existent", ACTOR),
    ).rejects.toThrow(NotFoundError);
  });

  it("clears the archive flags and writes timeline and audit entries", async () => {
    const prisma = await archived();

    const result = await reactivateMember(prisma, MEMBER_ID, ACTOR);

    expect(result.syncErrors).toEqual([]);

    const member = await prisma.member.findUnique({ where: { id: MEMBER_ID } });
    expect(member?.archived).toBe(false);
    expect(member?.archivedAt).toBeNull();

    const timeline = await prisma.timelineEntry.findMany({
      where: { memberId: MEMBER_ID },
      orderBy: { createdAt: "asc" },
    });
    expect(timeline.map((t) => t.action)).toEqual([
      "MEMBER_ARCHIVED",
      "MEMBER_REACTIVATED",
    ]);

    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID, action: "MEMBER_REACTIVATED" },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorId: ACTOR.id,
      diff: { archived: { old: true, new: false } },
    });
  });

  it("re-enables the account and re-adds the status group", async () => {
    const prisma = await archived();
    await prisma.member.update({
      where: { id: MEMBER_ID },
      data: { status: "MEMBER" },
    });

    await reactivateMember(prisma, MEMBER_ID, ACTOR);

    expect(mockOrchestrateReactivate).toHaveBeenCalledTimes(1);
    expect(mockOrchestrateReactivate.mock.calls[0][1]).toBe(MEMBER_ID);
    expect(mockOrchestrateAddToStatusGroup).toHaveBeenCalledTimes(1);
    expect(mockOrchestrateAddToStatusGroup.mock.calls[0][2]).toBe("MEMBER");
  });

  it("adds the status group and nothing else", async () => {
    const prisma = await archived();

    await reactivateMember(prisma, MEMBER_ID, ACTOR);

    const statuses = mockOrchestrateAddToStatusGroup.mock.calls.map(
      (c) => c[2],
    );
    expect(statuses).toEqual(["MEMBER_CANDIDATE_CANDIDATE"]);
  });

  it("does not hand back a position archiving ended", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "Főszerkesztő",
        authentikGroupIds: ["role-group-uuid"],
      },
    });
    await archiveMember(prisma, MEMBER_ID, ACTOR);
    vi.clearAllMocks();
    mockOrchestrateReactivate.mockResolvedValue({
      success: true,
      result: null,
    });
    mockOrchestrateAddToStatusGroup.mockResolvedValue({
      success: true,
      result: null,
    });

    await reactivateMember(prisma, MEMBER_ID, ACTOR);

    expect(
      await prisma.leadershipRole.findUnique({
        where: { memberId: MEMBER_ID },
      }),
    ).toBeNull();
    const statuses = mockOrchestrateAddToStatusGroup.mock.calls.map(
      (c) => c[2],
    );
    expect(statuses).toEqual(["MEMBER_CANDIDATE_CANDIDATE"]);
  });

  it("leaves a member who is not archived alone", async () => {
    const prisma = getTestPrisma();

    const result = await reactivateMember(prisma, MEMBER_ID, ACTOR);

    expect(result.syncErrors).toEqual([]);
    expect(mockOrchestrateReactivate).not.toHaveBeenCalled();
    expect(mockOrchestrateSyncWebsiteMember).not.toHaveBeenCalled();
    expect(mockOrchestrateAddToStatusGroup).not.toHaveBeenCalled();
    expect(
      await prisma.auditLog.count({
        where: { targetId: MEMBER_ID, action: "MEMBER_REACTIVATED" },
      }),
    ).toBe(0);
  });

  it("returns syncErrors from every target that failed, DB write kept", async () => {
    const prisma = await archived();
    mockOrchestrateReactivate.mockResolvedValueOnce({
      success: false,
      error: "Authentik unreachable",
    });
    mockOrchestrateSyncWebsiteMember.mockResolvedValueOnce({
      success: false,
      error: "Website webhook error: HTTP 500",
    });

    const result = await reactivateMember(prisma, MEMBER_ID, ACTOR);

    expect(result.syncErrors).toEqual([
      "Authentik unreachable",
      "Website webhook error: HTTP 500",
    ]);
    const member = await prisma.member.findUnique({ where: { id: MEMBER_ID } });
    expect(member?.archived).toBe(false);
  });
});

// ─── batchArchive ───────────────────────────────────────────────────────────

describe("batchArchive", () => {
  it("ends every archived member's position", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "Főszerkesztő",
        authentikGroupIds: ["role-group-uuid"],
      },
    });

    await batchArchive(prisma, [MEMBER_ID], ACTOR);

    expect(
      await prisma.leadershipRole.findUnique({
        where: { memberId: MEMBER_ID },
      }),
    ).toBeNull();
    expect(mockOrchestrateRemoveFromGroup.mock.calls.map((c) => c[2])).toEqual([
      LEADERSHIP_UUID,
      "role-group-uuid",
    ]);
  });

  it("archives multiple members with per-member timeline and audit log", async () => {
    const prisma = getTestPrisma();
    const id2 = crypto.randomUUID();
    await prisma.member.create({
      data: {
        id: id2,
        firstName: "Second",
        lastName: "Target",
        email: "second@test.com",
        joinedSemester: "2025/2026/1",
      },
    });

    const result = await batchArchive(prisma, [MEMBER_ID, id2], ACTOR);
    expect(result).toEqual({ count: 2, syncErrors: [] });

    const members = await prisma.member.findMany({
      where: { id: { in: [MEMBER_ID, id2] } },
    });
    expect(members.every((m) => m.archived)).toBe(true);
    expect(members.every((m) => m.archivedAt !== null)).toBe(true);

    const timeline = await prisma.timelineEntry.findMany();
    expect(timeline).toHaveLength(2);
    expect(timeline.every((t) => t.action === "MEMBER_ARCHIVED")).toBe(true);

    const audit = await prisma.auditLog.findMany();
    expect(audit).toHaveLength(2);
    expect(audit.every((a) => a.action === "MEMBER_ARCHIVED")).toBe(true);
  });

  it("removes each archived member from the Google Group when asked", async () => {
    const prisma = getTestPrisma();
    const id2 = crypto.randomUUID();
    await prisma.member.create({
      data: {
        id: id2,
        firstName: "Second",
        lastName: "Target",
        email: "second@test.com",
        joinedSemester: "2025/2026/1",
      },
    });

    await batchArchive(prisma, [MEMBER_ID, id2], ACTOR, {
      removeFromGoogleGroup: true,
    });

    expect(mockOrchestrateRemoveFromGoogleGroup).toHaveBeenCalledTimes(2);
    expect(
      mockOrchestrateRemoveFromGoogleGroup.mock.calls.map(
        ([, , email]) => email,
      ),
    ).toEqual(expect.arrayContaining(["target@test.com", "second@test.com"]));
  });

  it("skips already-archived members", async () => {
    const prisma = getTestPrisma();
    await prisma.member.update({
      where: { id: MEMBER_ID },
      data: { archived: true, archivedAt: new Date() },
    });

    const result = await batchArchive(prisma, [MEMBER_ID, ACTOR.id], ACTOR);
    expect(result).toEqual({ count: 1, syncErrors: [] });

    const timeline = await prisma.timelineEntry.findMany();
    expect(timeline).toHaveLength(1);
    expect(timeline[0].memberId).toBe(ACTOR.id);
  });

  it("returns count 0 when all members are already archived", async () => {
    const prisma = getTestPrisma();
    await prisma.member.updateMany({
      data: { archived: true, archivedAt: new Date() },
    });

    const result = await batchArchive(prisma, [MEMBER_ID, ACTOR.id], ACTOR);
    expect(result).toEqual({ count: 0, syncErrors: [] });

    const timeline = await prisma.timelineEntry.findMany();
    expect(timeline).toHaveLength(0);
  });

  it("deactivates every member even when one position removal throws", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "Főszerkesztő",
        authentikGroupIds: [],
      },
    });
    vi.stubEnv("AUTHENTIK_GROUP_LEADERSHIP_UUID", "");

    const result = await batchArchive(prisma, [MEMBER_ID, ACTOR.id], ACTOR);

    expect(result.count).toBe(2);
    expect(result.syncErrors).toEqual([
      "a pozíció megszüntetése nem sikerült: Missing Authentik group UUID for Leadership",
    ]);
    expect(mockOrchestrateDeactivate).toHaveBeenCalledTimes(2);
  });

  it("collects syncErrors from failed deactivations", async () => {
    const prisma = getTestPrisma();
    mockOrchestrateDeactivate
      .mockResolvedValueOnce({ success: false, error: "first failed" })
      .mockResolvedValueOnce({ success: false, error: "second failed" });

    const result = await batchArchive(prisma, [MEMBER_ID, ACTOR.id], ACTOR);

    expect(result.count).toBe(2);
    expect(result.syncErrors).toEqual(["first failed", "second failed"]);
  });
});

// ─── batchUpdateStatus ──────────────────────────────────────────────────────

describe("batchUpdateStatus", () => {
  it("updates status for multiple members with per-member timeline and audit log", async () => {
    const prisma = getTestPrisma();
    const result = await batchUpdateStatus(
      prisma,
      [MEMBER_ID, ACTOR.id],
      "MEMBER_CANDIDATE",
      ACTOR,
    );
    expect(result).toEqual({ count: 2, syncErrors: [] });

    const members = await prisma.member.findMany({
      where: { id: { in: [MEMBER_ID, ACTOR.id] } },
    });
    expect(members.every((m) => m.status === "MEMBER_CANDIDATE")).toBe(true);

    const timeline = await prisma.timelineEntry.findMany();
    expect(timeline).toHaveLength(2);
    expect(
      timeline.every(
        (t) => t.action === "STATUS_CHANGED" && t.status === "MEMBER_CANDIDATE",
      ),
    ).toBe(true);

    const audit = await prisma.auditLog.findMany();
    expect(audit).toHaveLength(2);
    expect(audit.every((a) => a.action === "STATUS_CHANGED")).toBe(true);
    expect(
      audit.every(
        (a) => (a.diff as Record<string, unknown>).status !== undefined,
      ),
    ).toBe(true);
  });

  it("skips members already at the target status", async () => {
    const prisma = getTestPrisma();
    await prisma.member.update({
      where: { id: MEMBER_ID },
      data: { status: "MEMBER" },
    });

    const result = await batchUpdateStatus(
      prisma,
      [MEMBER_ID, ACTOR.id],
      "MEMBER",
      ACTOR,
    );
    // Only ACTOR.id should be updated (was MEMBER_CANDIDATE_CANDIDATE)
    expect(result).toEqual({ count: 1, syncErrors: [] });

    const timeline = await prisma.timelineEntry.findMany();
    expect(timeline).toHaveLength(1);
    expect(timeline[0].memberId).toBe(ACTOR.id);
  });

  it("skips archived members", async () => {
    const prisma = getTestPrisma();
    await prisma.member.update({
      where: { id: MEMBER_ID },
      data: { archived: true, archivedAt: new Date() },
    });

    const result = await batchUpdateStatus(
      prisma,
      [MEMBER_ID, ACTOR.id],
      "MEMBER",
      ACTOR,
    );
    expect(result).toEqual({ count: 1, syncErrors: [] });
    expect((await prisma.timelineEntry.findMany())[0].memberId).toBe(ACTOR.id);
  });

  it("collects syncErrors from failed status changes", async () => {
    const prisma = getTestPrisma();
    mockOrchestrateStatusChange.mockResolvedValueOnce([
      { success: false, error: "remove failed" },
      { success: true, result: null },
    ]);

    const result = await batchUpdateStatus(
      prisma,
      [MEMBER_ID],
      "MEMBER",
      ACTOR,
    );

    expect(result.count).toBe(1);
    expect(result.syncErrors).toEqual(["remove failed"]);
  });
});

// ─── assignRole ─────────────────────────────────────────────────────────────

describe("assignRole", () => {
  beforeEach(async () => {
    await getTestPrisma().authentikGroup.createMany({
      data: [
        { authentikGroupId: "group-1", displayName: "Egy" },
        { authentikGroupId: "group-2", displayName: "Kettő" },
        { authentikGroupId: "group-3", displayName: "Három" },
      ],
    });
  });

  it("rejects a group outside the registry", async () => {
    const prisma = getTestPrisma();
    await expect(
      assignRole(
        prisma,
        MEMBER_ID,
        { label: "Lead", authentikGroupIds: ["group-1", "not-registered"] },
        ACTOR,
      ),
    ).rejects.toThrow(ValidationError);

    expect(
      await prisma.leadershipRole.findUnique({
        where: { memberId: MEMBER_ID },
      }),
    ).toBeNull();
    expect(mockOrchestrateAddToGroup).not.toHaveBeenCalled();
  });

  it("rejects a blank label", async () => {
    await expect(
      assignRole(
        getTestPrisma(),
        MEMBER_ID,
        { label: "   ", authentikGroupIds: [] },
        ACTOR,
      ),
    ).rejects.toThrow(ValidationError);
  });

  it("throws NotFoundError for non-existent member", async () => {
    const prisma = getTestPrisma();
    await expect(
      assignRole(
        prisma,
        "non-existent",
        { label: "Lead", authentikGroupIds: [] },
        ACTOR,
      ),
    ).rejects.toThrow(NotFoundError);
  });

  it("creates a new leadership role with timeline and audit log", async () => {
    const prisma = getTestPrisma();
    await assignRole(
      prisma,
      MEMBER_ID,
      { label: "Főszerkesztő", authentikGroupIds: ["group-1", "group-2"] },
      ACTOR,
    );

    const role = await prisma.leadershipRole.findUnique({
      where: { memberId: MEMBER_ID },
    });
    expect(role).toMatchObject({
      label: "Főszerkesztő",
      authentikGroupIds: ["group-1", "group-2"],
    });

    const timeline = await prisma.timelineEntry.findMany({
      where: { memberId: MEMBER_ID },
    });
    expect(timeline).toHaveLength(1);
    expect(timeline[0]).toMatchObject({
      action: "ROLE_ASSIGNED",
      roleLabel: "Főszerkesztő",
    });

    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: "ROLE_ASSIGNED",
      diff: {
        label: { old: null, new: "Főszerkesztő" },
        authentikGroupIds: { old: null, new: ["group-1", "group-2"] },
      },
    });
  });

  it("updates an existing role with ROLE_CHANGED timeline entry and audit log", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "PR-felelős",
        authentikGroupIds: ["group-1"],
      },
    });

    await assignRole(
      prisma,
      MEMBER_ID,
      { label: "Főszerkesztő", authentikGroupIds: ["group-1", "group-2"] },
      ACTOR,
    );

    const role = await prisma.leadershipRole.findUnique({
      where: { memberId: MEMBER_ID },
    });
    expect(role?.label).toBe("Főszerkesztő");
    expect(role?.authentikGroupIds).toEqual(["group-1", "group-2"]);

    // Timeline entry recorded for the role change
    const timeline = await prisma.timelineEntry.findMany({
      where: { memberId: MEMBER_ID },
    });
    expect(timeline).toHaveLength(1);
    expect(timeline[0]).toMatchObject({
      action: "ROLE_CHANGED",
      roleLabel: "Főszerkesztő",
    });

    // Audit log records the change under ROLE_CHANGED
    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: "ROLE_CHANGED",
      diff: {
        label: { old: "PR-felelős", new: "Főszerkesztő" },
        authentikGroupIds: { old: ["group-1"], new: ["group-1", "group-2"] },
      },
    });
  });

  it("is a no-op when label and groups are unchanged", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "Főszerkesztő",
        authentikGroupIds: ["group-1", "group-2"],
      },
    });

    await assignRole(
      prisma,
      MEMBER_ID,
      { label: "Főszerkesztő", authentikGroupIds: ["group-1", "group-2"] },
      ACTOR,
    );

    // No timeline or audit entries created
    const timeline = await prisma.timelineEntry.findMany({
      where: { memberId: MEMBER_ID },
    });
    expect(timeline).toHaveLength(0);
    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(0);
  });

  it("is a no-op when groups are passed in a different order", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "Főszerkesztő",
        authentikGroupIds: ["group-1", "group-2"],
      },
    });

    await assignRole(
      prisma,
      MEMBER_ID,
      { label: "Főszerkesztő", authentikGroupIds: ["group-2", "group-1"] },
      ACTOR,
    );

    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(0);
  });

  it("writes a ROLE_CHANGED entry when label is unchanged but group count changes", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "Főszerkesztő",
        authentikGroupIds: ["group-1"],
      },
    });

    await assignRole(
      prisma,
      MEMBER_ID,
      { label: "Főszerkesztő", authentikGroupIds: ["group-1", "group-2"] },
      ACTOR,
    );

    const role = await prisma.leadershipRole.findUnique({
      where: { memberId: MEMBER_ID },
    });
    expect(role?.authentikGroupIds).toEqual(["group-1", "group-2"]);

    const timeline = await prisma.timelineEntry.findMany({
      where: { memberId: MEMBER_ID },
    });
    expect(timeline).toHaveLength(1);
    expect(timeline[0]).toMatchObject({
      action: "ROLE_CHANGED",
      roleLabel: "Főszerkesztő",
    });

    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: "ROLE_CHANGED",
      diff: {
        label: { old: "Főszerkesztő", new: "Főszerkesztő" },
        authentikGroupIds: { old: ["group-1"], new: ["group-1", "group-2"] },
      },
    });
  });

  it("writes a ROLE_CHANGED entry when label is unchanged but group IDs differ", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "Főszerkesztő",
        authentikGroupIds: ["group-1", "group-2"],
      },
    });

    await assignRole(
      prisma,
      MEMBER_ID,
      { label: "Főszerkesztő", authentikGroupIds: ["group-1", "group-3"] },
      ACTOR,
    );

    const role = await prisma.leadershipRole.findUnique({
      where: { memberId: MEMBER_ID },
    });
    expect(role?.authentikGroupIds).toEqual(["group-1", "group-3"]);

    const timeline = await prisma.timelineEntry.findMany({
      where: { memberId: MEMBER_ID },
    });
    expect(timeline).toHaveLength(1);
    expect(timeline[0]).toMatchObject({
      action: "ROLE_CHANGED",
      roleLabel: "Főszerkesztő",
    });

    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: "ROLE_CHANGED",
      diff: {
        label: { old: "Főszerkesztő", new: "Főszerkesztő" },
        authentikGroupIds: {
          old: ["group-1", "group-2"],
          new: ["group-1", "group-3"],
        },
      },
    });
  });

  it("collects syncErrors from failed group operations", async () => {
    const prisma = getTestPrisma();
    mockOrchestrateAddToGroup.mockResolvedValueOnce({
      success: false,
      error: "add failed",
    });

    const result = await assignRole(
      prisma,
      MEMBER_ID,
      { label: "Lead", authentikGroupIds: ["group-1"] },
      ACTOR,
    );

    expect(result.syncErrors).toEqual(["add failed"]);
  });

  it("adds member to common Leadership group on new role assignment", async () => {
    const prisma = getTestPrisma();
    await assignRole(
      prisma,
      MEMBER_ID,
      { label: "Lead", authentikGroupIds: ["group-1"] },
      ACTOR,
    );

    const calledGroupIds = mockOrchestrateAddToGroup.mock.calls.map(
      (call) => call[2],
    );
    expect(calledGroupIds).toContain(LEADERSHIP_UUID);
    expect(calledGroupIds).toContain("group-1");
  });

  it("does not re-add member to Leadership group on role update", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "PR-felelős",
        authentikGroupIds: ["group-1"],
      },
    });

    await assignRole(
      prisma,
      MEMBER_ID,
      { label: "Főszerkesztő", authentikGroupIds: ["group-2"] },
      ACTOR,
    );

    const calledGroupIds = mockOrchestrateAddToGroup.mock.calls.map(
      (call) => call[2],
    );
    expect(calledGroupIds).not.toContain(LEADERSHIP_UUID);
  });
});

// ─── removeRole ─────────────────────────────────────────────────────────────

describe("removeRole", () => {
  it("throws NotFoundError for non-existent member", async () => {
    const prisma = getTestPrisma();
    await expect(removeRole(prisma, "non-existent", ACTOR)).rejects.toThrow(
      NotFoundError,
    );
  });

  it("does nothing if member has no role", async () => {
    const prisma = getTestPrisma();
    await removeRole(prisma, MEMBER_ID, ACTOR);

    const timeline = await prisma.timelineEntry.findMany({
      where: { memberId: MEMBER_ID },
    });
    expect(timeline).toHaveLength(0);
    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(0);
  });

  it("removes role with timeline and audit log", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "Főszerkesztő",
        authentikGroupIds: ["group-1"],
      },
    });

    await removeRole(prisma, MEMBER_ID, ACTOR);

    const role = await prisma.leadershipRole.findUnique({
      where: { memberId: MEMBER_ID },
    });
    expect(role).toBeNull();

    const timeline = await prisma.timelineEntry.findMany({
      where: { memberId: MEMBER_ID },
    });
    expect(timeline).toHaveLength(1);
    expect(timeline[0]).toMatchObject({
      action: "ROLE_REMOVED",
      roleLabel: "Főszerkesztő",
    });

    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: "ROLE_REMOVED",
      diff: { label: { old: "Főszerkesztő", new: null } },
    });
  });

  it("collects syncErrors from failed group removals", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "Lead",
        authentikGroupIds: ["group-1", "group-2"],
      },
    });
    mockOrchestrateRemoveFromGroup
      .mockResolvedValueOnce({ success: false, error: "remove 1 failed" })
      .mockResolvedValue({ success: true, result: null });

    const result = await removeRole(prisma, MEMBER_ID, ACTOR);

    expect(result.syncErrors).toEqual(["remove 1 failed"]);
  });

  it("removes member from common Leadership group on role removal", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "Lead",
        authentikGroupIds: ["group-1"],
      },
    });

    await removeRole(prisma, MEMBER_ID, ACTOR);

    const calledGroupIds = mockOrchestrateRemoveFromGroup.mock.calls.map(
      (call) => call[2],
    );
    expect(calledGroupIds).toContain(LEADERSHIP_UUID);
    expect(calledGroupIds).toContain("group-1");
  });
});

// ─── uploadMemberAvatar ─────────────────────────────────────────────────────

describe("uploadMemberAvatar", () => {
  const URLS = { avatarUrl: "/a.webp", portraitUrl: "/p.webp" };

  it("throws NotFoundError for non-existent member", async () => {
    const prisma = getTestPrisma();
    await expect(
      uploadMemberAvatar(prisma, "non-existent", URLS, ACTOR),
    ).rejects.toThrow(NotFoundError);
  });

  it("throws ForbiddenError when member tries to upload for another member", async () => {
    const prisma = getTestPrisma();
    const OTHER_MEMBER: Actor = { id: "some-other-member", role: "MEMBER" };
    await expect(
      uploadMemberAvatar(prisma, MEMBER_ID, URLS, OTHER_MEMBER),
    ).rejects.toThrow(ForbiddenError);
  });

  it("allows member to upload their own avatar", async () => {
    const prisma = getTestPrisma();
    const SELF: Actor = { id: MEMBER_ID, role: "MEMBER" };

    const result = await uploadMemberAvatar(prisma, MEMBER_ID, URLS, SELF);

    expect(result.member.avatarUrl).toBe("/a.webp");
    expect(result.member.portraitUrl).toBe("/p.webp");
  });

  it("writes an AVATAR_UPLOADED audit log entry and syncs on first upload", async () => {
    const prisma = getTestPrisma();
    await uploadMemberAvatar(prisma, MEMBER_ID, URLS, ACTOR);

    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: "AVATAR_UPLOADED" });
    expect(mockOrchestrateUpdateAttributes).toHaveBeenCalledTimes(1);
    const [, syncedId, syncedData] =
      mockOrchestrateUpdateAttributes.mock.calls[0];
    expect(syncedId).toBe(MEMBER_ID);
    expect(syncedData).toEqual({
      attributes: expect.objectContaining({ avatar_url: "/a.webp" }),
    });
  });

  it("writes an AVATAR_UPLOADED audit log entry on replace but skips the sync", async () => {
    const prisma = getTestPrisma();
    await prisma.member.update({
      where: { id: MEMBER_ID },
      data: URLS,
    });

    await uploadMemberAvatar(prisma, MEMBER_ID, URLS, ACTOR);

    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: "AVATAR_UPLOADED" });
    expect(mockOrchestrateUpdateAttributes).not.toHaveBeenCalled();
  });

  it("collects syncErrors when Authentik update fails", async () => {
    const prisma = getTestPrisma();
    mockOrchestrateUpdateAttributes.mockResolvedValueOnce({
      success: false,
      error: "Authentik unreachable",
    });

    const result = await uploadMemberAvatar(prisma, MEMBER_ID, URLS, ACTOR);

    expect(result.syncErrors).toEqual(["Authentik unreachable"]);
  });
});

// ─── removeMemberAvatar ─────────────────────────────────────────────────────

describe("removeMemberAvatar", () => {
  it("throws NotFoundError for non-existent member", async () => {
    const prisma = getTestPrisma();
    await expect(
      removeMemberAvatar(prisma, "non-existent", ACTOR),
    ).rejects.toThrow(NotFoundError);
  });

  it("throws ForbiddenError when member tries to remove another member's avatar", async () => {
    const prisma = getTestPrisma();
    const OTHER_MEMBER: Actor = { id: "some-other-member", role: "MEMBER" };
    await expect(
      removeMemberAvatar(prisma, MEMBER_ID, OTHER_MEMBER),
    ).rejects.toThrow(ForbiddenError);
  });

  it("is a no-op when member has no avatar", async () => {
    const prisma = getTestPrisma();
    await removeMemberAvatar(prisma, MEMBER_ID, ACTOR);

    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(0);
    expect(mockOrchestrateUpdateAttributes).not.toHaveBeenCalled();
  });

  it("clears URLs and writes AVATAR_REMOVED audit log entry", async () => {
    const prisma = getTestPrisma();
    await prisma.member.update({
      where: { id: MEMBER_ID },
      data: { avatarUrl: "/old.webp", portraitUrl: "/old-p.webp" },
    });

    const result = await removeMemberAvatar(prisma, MEMBER_ID, ACTOR);

    expect(result.member.avatarUrl).toBeNull();
    expect(result.member.portraitUrl).toBeNull();

    const audit = await prisma.auditLog.findMany({
      where: { targetId: MEMBER_ID },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: "AVATAR_REMOVED" });
  });

  it("skips the sync when only the portrait was set", async () => {
    const prisma = getTestPrisma();
    await prisma.member.update({
      where: { id: MEMBER_ID },
      data: { portraitUrl: "/old-p.webp" },
    });

    const result = await removeMemberAvatar(prisma, MEMBER_ID, ACTOR);

    expect(result.member.portraitUrl).toBeNull();
    expect(mockOrchestrateUpdateAttributes).not.toHaveBeenCalled();
  });

  it("collects syncErrors when Authentik update fails", async () => {
    const prisma = getTestPrisma();
    await prisma.member.update({
      where: { id: MEMBER_ID },
      data: { avatarUrl: "/old.webp", portraitUrl: "/old-p.webp" },
    });
    mockOrchestrateUpdateAttributes.mockResolvedValueOnce({
      success: false,
      error: "Authentik unreachable",
    });

    const result = await removeMemberAvatar(prisma, MEMBER_ID, ACTOR);

    expect(result.syncErrors).toEqual(["Authentik unreachable"]);
  });
});

// ─── Manager-only mutations ──────────────────────────────────────────────────

describe("member management guards", () => {
  it("rejects a member creating another member", async () => {
    await expect(
      createMember(
        getTestPrisma(),
        { firstName: "A", lastName: "B", email: "a@b.com" },
        MEMBER_ACTOR,
      ),
    ).rejects.toThrow(ForbiddenError);
    expect(mockCreateAuthentikUser).not.toHaveBeenCalled();
  });

  it("rejects a member archiving anyone, themselves included", async () => {
    await expect(
      archiveMember(getTestPrisma(), MEMBER_ID, MEMBER_ACTOR),
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects a member reactivating anyone", async () => {
    await expect(
      reactivateMember(getTestPrisma(), MEMBER_ID, MEMBER_ACTOR),
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects a member batch-archiving", async () => {
    await expect(
      batchArchive(getTestPrisma(), [MEMBER_ID], MEMBER_ACTOR),
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects a member batch-updating status", async () => {
    await expect(
      batchUpdateStatus(getTestPrisma(), [MEMBER_ID], "MEMBER", MEMBER_ACTOR),
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects a member assigning a leadership role", async () => {
    await expect(
      assignRole(
        getTestPrisma(),
        MEMBER_ID,
        { label: "Stúdióvezető", authentikGroupIds: [] },
        MEMBER_ACTOR,
      ),
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects a member removing a leadership role", async () => {
    await expect(
      removeRole(getTestPrisma(), MEMBER_ID, MEMBER_ACTOR),
    ).rejects.toThrow(ForbiddenError);
  });

  it("leaves the member untouched when the guard rejects", async () => {
    const prisma = getTestPrisma();
    await expect(
      archiveMember(prisma, MEMBER_ID, MEMBER_ACTOR),
    ).rejects.toThrow(ForbiddenError);

    const member = await prisma.member.findUnique({ where: { id: MEMBER_ID } });
    expect(member?.archived).toBe(false);
  });
});

describe("listAuthentikGroups", () => {
  it("returns the registry ordered by display name", async () => {
    const prisma = getTestPrisma();
    await prisma.authentikGroup.createMany({
      data: [
        { authentikGroupId: "uuid-b", displayName: "Vezetőség" },
        { authentikGroupId: "uuid-a", displayName: "Főszerkesztő" },
      ],
    });

    const groups = await listAuthentikGroups(prisma, ACTOR);

    expect(groups.map((g) => g.displayName)).toEqual([
      "Főszerkesztő",
      "Vezetőség",
    ]);
  });

  it("throws ForbiddenError for a regular member", async () => {
    await expect(
      listAuthentikGroups(getTestPrisma(), MEMBER_ACTOR),
    ).rejects.toThrow(ForbiddenError);
  });
});

// ─── website sync fan-out ────────────────────────────────────────────────────

describe("website sync", () => {
  function pushedIds() {
    return mockOrchestrateSyncWebsiteMember.mock.calls.map((c) => c[1]);
  }

  it("pushes the new member on create", async () => {
    mockCreateAuthentikUser.mockResolvedValue({
      uuid: crypto.randomUUID(),
      username: "jkovacs",
      name: "János Kovács",
      email: "jkovacs@bsstudio.hu",
    });

    const { member } = await createMember(
      getTestPrisma(),
      {
        firstName: "János",
        lastName: "Kovács",
        email: "jkovacs@bsstudio.hu",
        mobile: "+36301234567",
      },
      ACTOR,
    );

    expect(pushedIds()).toEqual([member.id]);
  });

  it.each([
    [{ firstName: "János" }],
    [{ lastName: "Kovács" }],
    [{ nickname: "Jani" }],
    [{ status: "MEMBER" as const }],
  ])("pushes when %j changes", async (patch) => {
    await updateMember(getTestPrisma(), MEMBER_ID, patch, ACTOR);

    expect(pushedIds()).toEqual([MEMBER_ID]);
  });

  it.each([
    [{ mobile: "+36301234567" }],
    [{ email: "moved@bsstudio.hu" }],
    [{ university: "BME" }],
    [{ major: "Villamosmérnök" }],
    [{ dormRoom: "1408" }],
  ])("does not push when only %j changes", async (patch) => {
    await updateMember(getTestPrisma(), MEMBER_ID, patch, ACTOR);

    expect(mockOrchestrateSyncWebsiteMember).not.toHaveBeenCalled();
  });

  it("pushes once per avatar change, and not when the url is unchanged", async () => {
    const prisma = getTestPrisma();
    const URLS = { avatarUrl: "/a.webp", portraitUrl: "/p.webp" };

    await uploadMemberAvatar(prisma, MEMBER_ID, URLS, ACTOR);
    expect(pushedIds()).toEqual([MEMBER_ID]);

    // Replacing the image leaves the url identical, so there is nothing to tell anyone.
    await uploadMemberAvatar(prisma, MEMBER_ID, URLS, ACTOR);
    expect(pushedIds()).toEqual([MEMBER_ID]);

    await removeMemberAvatar(prisma, MEMBER_ID, ACTOR);
    expect(pushedIds()).toEqual([MEMBER_ID, MEMBER_ID]);
  });

  it("pushes on archive and again on reactivation", async () => {
    const prisma = getTestPrisma();

    await archiveMember(prisma, MEMBER_ID, ACTOR);
    expect(pushedIds()).toEqual([MEMBER_ID]);

    await reactivateMember(prisma, MEMBER_ID, ACTOR);
    expect(pushedIds()).toEqual([MEMBER_ID, MEMBER_ID]);
  });

  it("pushes a second time on archive when a position had to be ended", async () => {
    const prisma = getTestPrisma();
    await prisma.leadershipRole.create({
      data: {
        memberId: MEMBER_ID,
        label: "Főszerkesztő",
        authentikGroupIds: [],
      },
    });

    await archiveMember(prisma, MEMBER_ID, ACTOR);

    // removeRole pushes too, and by then the member is already archived — so both
    // pushes send the same archive rather than one of them resurrecting them.
    expect(pushedIds()).toEqual([MEMBER_ID, MEMBER_ID]);
  });

  it("pushes every member of a batch archive", async () => {
    const prisma = getTestPrisma();
    const id2 = crypto.randomUUID();
    await prisma.member.create({
      data: {
        id: id2,
        firstName: "Second",
        lastName: "Member",
        email: "second@bsstudio.hu",
        joinedSemester: "2025/2026/1",
      },
    });

    await batchArchive(prisma, [MEMBER_ID, id2], ACTOR);

    expect(pushedIds().sort()).toEqual([MEMBER_ID, id2].sort());
  });

  it("pushes every member of a batch status change", async () => {
    await batchUpdateStatus(getTestPrisma(), [MEMBER_ID], "MEMBER", ACTOR);

    expect(pushedIds()).toEqual([MEMBER_ID]);
  });

  it("pushes when a position is assigned and when it is removed", async () => {
    const prisma = getTestPrisma();

    await assignRole(
      prisma,
      MEMBER_ID,
      { label: "Főszerkesztő", authentikGroupIds: [] },
      ACTOR,
    );
    expect(pushedIds()).toEqual([MEMBER_ID]);

    await removeRole(prisma, MEMBER_ID, ACTOR);
    expect(pushedIds()).toEqual([MEMBER_ID, MEMBER_ID]);
  });

  it("does not push when an identical role assignment changes nothing", async () => {
    const prisma = getTestPrisma();
    await assignRole(
      prisma,
      MEMBER_ID,
      { label: "Főszerkesztő", authentikGroupIds: [] },
      ACTOR,
    );
    mockOrchestrateSyncWebsiteMember.mockClear();

    await assignRole(
      prisma,
      MEMBER_ID,
      { label: "Főszerkesztő", authentikGroupIds: [] },
      ACTOR,
    );

    expect(mockOrchestrateSyncWebsiteMember).not.toHaveBeenCalled();
  });

  it("surfaces a failed push as a syncError without failing the write", async () => {
    mockOrchestrateSyncWebsiteMember.mockResolvedValue({
      success: false,
      error: "Website webhook error: HTTP 500",
    });

    const result = await updateMember(
      getTestPrisma(),
      MEMBER_ID,
      { nickname: "Jani" },
      ACTOR,
    );

    expect(result.member.nickname).toBe("Jani");
    expect(result.syncErrors).toContain("Website webhook error: HTTP 500");
  });
});

describe("active directory sync", () => {
  function syncedIds() {
    return mockOrchestrateSyncActiveDirectoryUser.mock.calls.map((c) => c[1]);
  }

  async function createJanos() {
    mockCreateAuthentikUser.mockResolvedValue({
      uuid: crypto.randomUUID(),
      username: "jkovacs",
      name: "János Kovács",
      email: "jkovacs@bsstudio.hu",
    });
    return createMember(
      getTestPrisma(),
      {
        firstName: "János",
        lastName: "Kovács",
        email: "jkovacs@bsstudio.hu",
        mobile: "+36301234567",
      },
      ACTOR,
    );
  }

  it("creates the AD account with the Authentik username", async () => {
    const { member } = await createJanos();

    expect(mockOrchestrateCreateActiveDirectoryUser).toHaveBeenCalledWith(
      getTestPrisma(),
      member.id,
      "jkovacs",
    );
  });

  it("pushes the DN to Authentik when AD is configured", async () => {
    stubActiveDirectoryEnv();

    const { member } = await createJanos();

    expect(mockBuildAuthentikAttributes).toHaveBeenCalledWith(
      expect.objectContaining({ id: member.id }),
    );
    expect(mockOrchestrateUpdateAttributes).toHaveBeenCalledOnce();
    expect(mockOrchestrateUpdateAttributes).toHaveBeenCalledWith(
      getTestPrisma(),
      member.id,
      { attributes: mockBuildAuthentikAttributes.mock.results[0].value },
    );
  });

  it("sends no extra Authentik update without AD", async () => {
    await createJanos();

    expect(mockOrchestrateUpdateAttributes).not.toHaveBeenCalled();
  });

  it("reports a failed AD create without failing the member", async () => {
    mockOrchestrateCreateActiveDirectoryUser.mockResolvedValue({
      success: false,
      error: "Active Directory error: x",
    });

    const { member, syncErrors } = await createJanos();

    expect(member.firstName).toBe("János");
    expect(syncErrors).toContain("Active Directory error: x");
  });

  it.each([[{ firstName: "János" }], [{ lastName: "Kovács" }]])(
    "syncs AD when %j changes",
    async (patch) => {
      await updateMember(getTestPrisma(), MEMBER_ID, patch, ACTOR);

      expect(syncedIds()).toEqual([MEMBER_ID]);
    },
  );

  it.each([
    [{ nickname: "Jani" }],
    [{ email: "moved@bsstudio.hu" }],
    [{ mobile: "+36301234567" }],
    [{ status: "MEMBER" as const }],
  ])("leaves AD alone when only %j changes", async (patch) => {
    await updateMember(getTestPrisma(), MEMBER_ID, patch, ACTOR);

    expect(mockOrchestrateSyncActiveDirectoryUser).not.toHaveBeenCalled();
  });

  it("syncs AD on archive and again on reactivation", async () => {
    const prisma = getTestPrisma();

    await archiveMember(prisma, MEMBER_ID, ACTOR);
    expect(syncedIds()).toEqual([MEMBER_ID]);

    await reactivateMember(prisma, MEMBER_ID, ACTOR);
    expect(syncedIds()).toEqual([MEMBER_ID, MEMBER_ID]);
  });

  it("does not sync AD for a member already archived", async () => {
    const prisma = getTestPrisma();
    await archiveMember(prisma, MEMBER_ID, ACTOR);
    mockOrchestrateSyncActiveDirectoryUser.mockClear();

    await archiveMember(prisma, MEMBER_ID, ACTOR);
    await archiveMember(prisma, MEMBER_ID, ACTOR, {
      removeFromGoogleGroup: true,
    });

    expect(mockOrchestrateSyncActiveDirectoryUser).not.toHaveBeenCalled();
  });

  it("does not sync AD when reactivating a member who is not archived", async () => {
    await reactivateMember(getTestPrisma(), MEMBER_ID, ACTOR);

    expect(mockOrchestrateSyncActiveDirectoryUser).not.toHaveBeenCalled();
  });

  it("syncs AD once per member a batch archive archives", async () => {
    const prisma = getTestPrisma();
    const id2 = crypto.randomUUID();
    const alreadyArchived = crypto.randomUUID();
    await prisma.member.createMany({
      data: [
        {
          id: id2,
          firstName: "Second",
          lastName: "Member",
          email: "second@bsstudio.hu",
          joinedSemester: "2025/2026/1",
        },
        {
          id: alreadyArchived,
          firstName: "Gone",
          lastName: "Member",
          email: "gone@bsstudio.hu",
          joinedSemester: "2025/2026/1",
          archived: true,
          archivedAt: new Date(),
        },
      ],
    });

    await batchArchive(prisma, [MEMBER_ID, id2, alreadyArchived], ACTOR);

    expect(syncedIds().sort()).toEqual([MEMBER_ID, id2].sort());
  });

  it("leaves AD alone on role, avatar and status changes", async () => {
    const prisma = getTestPrisma();

    await assignRole(
      prisma,
      MEMBER_ID,
      { label: "Főszerkesztő", authentikGroupIds: [] },
      ACTOR,
    );
    await removeRole(prisma, MEMBER_ID, ACTOR);
    await uploadMemberAvatar(
      prisma,
      MEMBER_ID,
      { avatarUrl: "/a.webp", portraitUrl: "/p.webp" },
      ACTOR,
    );
    await removeMemberAvatar(prisma, MEMBER_ID, ACTOR);
    await batchUpdateStatus(prisma, [MEMBER_ID], "MEMBER", ACTOR);

    expect(mockOrchestrateCreateActiveDirectoryUser).not.toHaveBeenCalled();
    expect(mockOrchestrateSyncActiveDirectoryUser).not.toHaveBeenCalled();
  });
});
