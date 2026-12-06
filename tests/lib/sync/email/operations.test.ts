import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MembershipStatus,
  SyncJobStatus,
  SyncOperation,
  SyncTarget,
} from "@/app/generated/prisma/client";
import { stubActiveDirectoryEnv } from "../../../helpers";
import { getTestPrisma } from "../../../setup";

const { mockSendEmail } = vi.hoisted(() => ({ mockSendEmail: vi.fn() }));

vi.mock("@/lib/email/smtp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email/smtp")>()),
  sendEmail: mockSendEmail,
}));

import { buildWelcomeEmail } from "@/lib/sync/email/payload";

const MEMBER_ID = "authentik-uuid-1";
const OTHER_MEMBER_ID = "authentik-uuid-2";
const LIST = "bss@simonyi.bme.hu";

async function seedMember(
  id = MEMBER_ID,
  overrides: {
    archived?: boolean;
    email?: string;
    status?: MembershipStatus;
  } = {},
) {
  await getTestPrisma().member.create({
    data: {
      id,
      firstName: "János",
      lastName: "Kovács",
      email: overrides.email ?? `${id}@bsstudio.hu`,
      status: overrides.status ?? "MEMBER_CANDIDATE_CANDIDATE",
      joinedSemester: "2025/2026/1",
      archived: overrides.archived ?? false,
    },
  });
}

async function createJob(job: {
  target: SyncTarget;
  operation: SyncOperation;
  status: SyncJobStatus;
  memberId?: string;
  payload?: object;
  createdAt?: Date;
}) {
  const { memberId = MEMBER_ID, payload = {}, ...rest } = job;
  return getTestPrisma().syncJob.create({
    data: { ...rest, memberId, payload },
  });
}

function joinMailingList(status: SyncJobStatus, groupEmail = LIST) {
  return createJob({
    target: "GOOGLE_GROUP",
    operation: "ADD_TO_GROUP",
    status,
    payload: { email: `${MEMBER_ID}@bsstudio.hu`, groupEmail },
  });
}

function createLetterJob(payload: object = { username: "jkovacs" }) {
  return createJob({
    target: "EMAIL",
    operation: "SEND_WELCOME_EMAIL",
    status: "PENDING",
    payload,
  });
}

async function run(
  payload: object = { username: "jkovacs" },
  letter?: { id: string },
) {
  const { emailHandlers } = await import("@/lib/sync/email/operations");
  const handler = emailHandlers.SEND_WELCOME_EMAIL;
  if (!handler) throw new Error("SEND_WELCOME_EMAIL is not registered");
  const { id } = letter ?? (await createLetterJob(payload));
  return handler(
    payload as Record<string, unknown>,
    MEMBER_ID,
    getTestPrisma(),
    id,
  );
}

function sentEmail() {
  const [email] = mockSendEmail.mock.calls[0] as [
    { to: string; subject: string; html: string; text: string },
  ];
  return email;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSendEmail.mockResolvedValue({
    messageId: "<abc@bsstudio.hu>",
    response: "250 2.0.0 OK",
  });
  vi.stubEnv("APP_URL", "https://backstage.bsstudio.hu");
  vi.stubEnv("AUTHENTIK_URL", "https://login.bsstudio.hu/");
  vi.stubEnv("GOOGLE_GROUP_EMAIL", LIST);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("SEND_WELCOME_EMAIL", () => {
  it("sends the letter to the address the member row carries now", async () => {
    await seedMember(MEMBER_ID, { email: "kovacs.janos@bsstudio.hu" });

    const result = await run();

    expect(result).toMatchObject({ messageId: "<abc@bsstudio.hu>" });
    const email = sentEmail();
    expect(email.to).toBe("kovacs.janos@bsstudio.hu");
    expect(email.subject).toContain("Üdvözlet a stúdióban");
    expect(email.html).toContain("Szia János");
    expect(email.html).toContain("jkovacs");
  });

  it("copies the studio's contact address by Bcc", async () => {
    vi.stubEnv("SMTP_CONTACT", "info@bsstudio.hu");
    await seedMember();

    await run();

    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ bcc: "info@bsstudio.hu" }),
    );
  });

  // A configured trailing slash would otherwise reach an href as `…hu//`.
  it("normalises the Authentik URL and absolutises the portal link", async () => {
    await seedMember();

    await run();

    const { html } = sentEmail();
    expect(html).toContain('href="https://login.bsstudio.hu"');
    expect(html).toContain('href="https://backstage.bsstudio.hu"');
  });

  it("names the mailing list once the member's join to it succeeded", async () => {
    await seedMember();
    await joinMailingList("SUCCESS");

    await run();

    expect(sentEmail().html).toContain(`href="mailto:${LIST}"`);
  });

  it.each([["FAILED"], ["SKIPPED"]] as const)(
    "leaves the mailing list out when the join is %s",
    async (status) => {
      await seedMember();
      await joinMailingList(status);

      await run();

      expect(sentEmail().html).not.toContain("levelezőlista");
    },
  );

  it("does not count a join to another list", async () => {
    await seedMember();
    await joinMailingList("SUCCESS", "alumni@simonyi.bme.hu");

    await run();

    expect(sentEmail().html).not.toContain("levelezőlista");
  });

  it("leaves the mailing list out when the deployment has none", async () => {
    await seedMember();
    await joinMailingList("SUCCESS");
    vi.stubEnv("GOOGLE_GROUP_EMAIL", "");

    await run();

    expect(sentEmail().html).not.toContain("levelezőlista");
  });

  // Only reachable by retrying a letter that failed before the member was archived.
  it("refuses to welcome an archived member", async () => {
    await seedMember(MEMBER_ID, { archived: true });

    await expect(run()).rejects.toThrow("Member is archived");
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it.each([[{}], [{ username: "" }], [{ username: 42 }]])(
    "fails on a payload with no usable username (%j)",
    async (payload) => {
      await seedMember();

      await expect(run(payload)).rejects.toThrow("no username");
      expect(mockSendEmail).not.toHaveBeenCalled();
    },
  );

  it.each([["APP_URL"], ["AUTHENTIK_URL"]])(
    "fails when %s is not configured",
    async (name) => {
      await seedMember();
      vi.stubEnv(name, "");

      await expect(run()).rejects.toThrow(/Missing (APP_URL|AUTHENTIK_URL)/);
    },
  );

  describe("while the account is not ready", () => {
    it("refuses while the member's Active Directory job is FAILED", async () => {
      await seedMember();
      await createJob({
        target: "ACTIVE_DIRECTORY",
        operation: "CREATE_USER",
        status: "FAILED",
      });

      await expect(run()).rejects.toThrow(/Authentik and Active Directory/);
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("refuses while an Authentik job is PENDING", async () => {
      await seedMember();
      await createJob({
        target: "AUTHENTIK",
        operation: "UPDATE_USER",
        status: "PENDING",
      });

      await expect(run()).rejects.toThrow(/Authentik and Active Directory/);
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("sends once the blocking job was retried to SUCCESS", async () => {
      await seedMember();
      const job = await createJob({
        target: "ACTIVE_DIRECTORY",
        operation: "CREATE_USER",
        status: "FAILED",
      });
      await expect(run()).rejects.toThrow();

      await getTestPrisma().syncJob.update({
        where: { id: job.id },
        data: { status: "SUCCESS" },
      });

      await expect(run()).resolves.toBeDefined();
      expect(mockSendEmail).toHaveBeenCalledTimes(1);
    });

    // A retry long after creation: a later edit's failure says nothing about the account.
    it("is not blocked by a job created after the letter", async () => {
      await seedMember();
      const letter = await createLetterJob();
      await createJob({
        target: "AUTHENTIK",
        operation: "UPDATE_USER",
        status: "FAILED",
        createdAt: new Date(letter.createdAt.getTime() + 60_000),
      });

      await run(undefined, letter);

      expect(mockSendEmail).toHaveBeenCalledTimes(1);
    });

    it("is not blocked by a SKIPPED Active Directory job", async () => {
      await seedMember();
      await createJob({
        target: "ACTIVE_DIRECTORY",
        operation: "CREATE_USER",
        status: "SKIPPED",
      });

      await run();

      expect(mockSendEmail).toHaveBeenCalledTimes(1);
    });

    it("is not blocked by another member's job or another target's", async () => {
      await seedMember();
      await seedMember(OTHER_MEMBER_ID);
      await createJob({
        target: "WEBSITE",
        operation: "SYNC_MEMBER",
        status: "FAILED",
      });
      await createJob({
        target: "ACTIVE_DIRECTORY",
        operation: "CREATE_USER",
        status: "FAILED",
        memberId: OTHER_MEMBER_ID,
      });

      await run();

      expect(mockSendEmail).toHaveBeenCalledTimes(1);
    });
  });
});

describe("buildWelcomeEmail", () => {
  it("offers the workstation line only with Active Directory configured", () => {
    expect(
      buildWelcomeEmail({ firstName: "János" }, "jkovacs", null)
        .workstationLogin,
    ).toBe(false);

    stubActiveDirectoryEnv();

    expect(
      buildWelcomeEmail({ firstName: "János" }, "jkovacs", null)
        .workstationLogin,
    ).toBe(true);
  });
});

describe("SEND_DATA_REVIEW_EMAIL", () => {
  async function runReview(memberId = MEMBER_ID) {
    const { emailHandlers } = await import("@/lib/sync/email/operations");
    const handler = emailHandlers.SEND_DATA_REVIEW_EMAIL;
    if (!handler) throw new Error("SEND_DATA_REVIEW_EMAIL is not registered");
    const { id } = await createJob({
      target: "EMAIL",
      operation: "SEND_DATA_REVIEW_EMAIL",
      status: "PENDING",
      memberId,
    });
    return handler({}, memberId, getTestPrisma(), id);
  }

  it("sends the letter to the member's current address with no Bcc", async () => {
    vi.stubEnv("SMTP_CONTACT", "info@bsstudio.hu");
    await seedMember(MEMBER_ID, { email: "kovacs.janos@bsstudio.hu" });

    const result = await runReview();

    expect(result).toMatchObject({ messageId: "<abc@bsstudio.hu>" });
    const email = sentEmail();
    expect(email).not.toHaveProperty("bcc");
    expect(email.to).toBe("kovacs.janos@bsstudio.hu");
    expect(email.subject).toBe("Naprakészek az adataid? 📋");
    expect(email.html).toContain("Szia János");
    expect(email.html).toContain('href="https://backstage.bsstudio.hu"');
  });

  it.each([
    ["an archived member", { archived: true }],
    ["an alumnus", { status: "ALUMNI" as const }],
  ])("refuses %s", async (_name, overrides) => {
    await seedMember(MEMBER_ID, overrides);

    await expect(runReview()).rejects.toThrow(
      "no longer asked to review their data",
    );
    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});
