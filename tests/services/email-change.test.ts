import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditAction, Prisma } from "@/app/generated/prisma/client";
import { getTestPrisma } from "../setup";

const {
  mockSendEmail,
  mockCaptureServiceError,
  mockOrchestrateUpdateAttributes,
  mockGroup,
} = vi.hoisted(() => ({
  mockSendEmail: vi.fn(),
  mockCaptureServiceError: vi.fn(),
  mockOrchestrateUpdateAttributes: vi.fn(),
  // One mock for both calls, so a test sees the order they came in.
  mockGroup: vi.fn(),
}));

vi.mock("@/lib/email/smtp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email/smtp")>()),
  sendEmail: mockSendEmail,
}));

vi.mock("@/lib/observability/capture", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/observability/capture")>()),
  captureServiceError: mockCaptureServiceError,
}));

vi.mock("@/lib/sync/authentik/orchestrators", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/sync/authentik/orchestrators")
  >()),
  orchestrateUpdateAttributes: mockOrchestrateUpdateAttributes,
}));

vi.mock("@/lib/google/groups", () => ({
  addGroupMember: (...args: string[]) => mockGroup("add", ...args),
  removeGroupMember: (...args: string[]) => mockGroup("remove", ...args),
}));

import { hashEmailChangeToken } from "@/lib/email-change";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Actor } from "@/lib/permissions";
import {
  cancelEmailChange,
  confirmEmailChange,
  emailChangeMailingLists,
  findEmailChangeByToken,
  getEmailChangeRequest,
  requestEmailChange,
} from "@/lib/services/email-change";

const EMAIL = "kovacs.janos@bsstudio.hu";
const NEW_EMAIL = "janos.uj@example.hu";
const OTHER_ID = "other-member-id";
const OTHER_EMAIL = "nagy.anna@bsstudio.hu";
const TOKEN = "known-token";
const MAIN_LIST = "tagok@example.hu";
const ALUMNI_LIST = "oregek@example.hu";

let member: Actor;

beforeEach(async () => {
  vi.clearAllMocks();
  mockSendEmail.mockResolvedValue({
    messageId: "<abc@bsstudio.hu>",
    response: "250 2.0.0 OK",
  });
  mockOrchestrateUpdateAttributes.mockResolvedValue({
    success: true,
    result: null,
  });
  mockGroup.mockResolvedValue({});
  vi.stubEnv("APP_URL", "https://backstage.example.hu");
  vi.stubEnv("SMTP_HOST", "smtp.example.hu");
  vi.stubEnv("SMTP_FROM", "BSS <noreply@example.hu>");
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_KEY", "base64-key");
  vi.stubEnv("GOOGLE_GROUP_EMAIL", MAIN_LIST);
  vi.stubEnv("GOOGLE_ALUMNI_GROUP_EMAIL", ALUMNI_LIST);

  // The rate limiter outlives a test, so each one gets a member it has not seen.
  member = { id: randomUUID(), role: "MEMBER" };

  await getTestPrisma().member.createMany({
    data: [
      {
        id: member.id,
        firstName: "János",
        lastName: "Kovács",
        email: EMAIL,
        status: "MEMBER",
        joinedSemester: "2025/2026/1",
      },
      {
        id: OTHER_ID,
        firstName: "Anna",
        lastName: "Nagy",
        email: OTHER_EMAIL,
        status: "MEMBER",
        joinedSemester: "2025/2026/1",
      },
    ],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function request(email: string, actor = member) {
  return requestEmailChange(getTestPrisma(), actor, { email });
}

function storedRequest() {
  return getTestPrisma().emailChangeRequest.findUnique({
    where: { memberId: member.id },
  });
}

function writeAudit(targetId: string, action: AuditAction, diff: object) {
  return getTestPrisma().auditLog.create({ data: { targetId, action, diff } });
}

/** The token in the link of the nth letter sent. */
function sentToken(nth = 0): string {
  const [{ html }] = mockSendEmail.mock.calls[nth] as [{ html: string }];
  const token = html.match(/\/email-change\/([\w-]+)"/)?.[1];
  if (!token) throw new Error("The letter carries no confirmation link");
  return token;
}

function seedRequest({
  memberId = member.id,
  email = NEW_EMAIL,
  expiresAt = new Date(Date.now() + 60_000),
} = {}) {
  return getTestPrisma().emailChangeRequest.create({
    data: {
      memberId,
      email,
      expiresAt,
      tokenHash: hashEmailChangeToken(TOKEN),
    },
  });
}

function updateStoredMember(data: Prisma.MemberUpdateInput, id = member.id) {
  return getTestPrisma().member.update({ where: { id }, data });
}

function storedMember(id = member.id) {
  return getTestPrisma().member.findUnique({ where: { id } });
}

function confirmChange(options = {}, token = TOKEN) {
  return confirmEmailChange(getTestPrisma(), member, token, {
    addNewToGroup: false,
    removeOldFromGroup: false,
    ...options,
  });
}

const INVALID_LINK = {
  userMessage: "A megerősítő link érvénytelen vagy lejárt",
};

describe("requestEmailChange", () => {
  it("mails a link to the new address and stores only its hash", async () => {
    const before = Date.now();

    const result = await request(NEW_EMAIL);

    expect(mockSendEmail).toHaveBeenCalledOnce();
    const [letter] = mockSendEmail.mock.calls[0];
    expect(letter).toMatchObject({
      to: NEW_EMAIL,
      subject: "Erősítsd meg az új email címed ✉️",
    });
    expect(letter).not.toHaveProperty("bcc");
    expect(letter.html).toContain("Szia János");
    expect(letter.html).toContain(
      'href="https://backstage.example.hu/email-change/',
    );

    const stored = await storedRequest();
    expect(stored).toMatchObject({
      email: NEW_EMAIL,
      tokenHash: hashEmailChangeToken(sentToken()),
    });
    expect(result).toEqual({ email: NEW_EMAIL, expiresAt: stored?.expiresAt });
    expect(result.expiresAt.getTime()).toBeGreaterThanOrEqual(
      before + 60 * 60_000,
    );
    expect(result.expiresAt.getTime()).toBeLessThanOrEqual(
      Date.now() + 60 * 60_000,
    );
  });

  it("leaves the member's address and audit log alone", async () => {
    await request(NEW_EMAIL);

    expect(
      await getTestPrisma().member.findUnique({ where: { id: member.id } }),
    ).toMatchObject({ email: EMAIL });
    expect(await getTestPrisma().auditLog.count()).toBe(0);
    expect(await getTestPrisma().syncJob.count()).toBe(0);
  });

  it("trims the address", async () => {
    await request(`  ${NEW_EMAIL} `);

    expect(await storedRequest()).toMatchObject({ email: NEW_EMAIL });
  });

  it("replaces an earlier request", async () => {
    await request(NEW_EMAIL);
    await request("janos.masik@example.hu");

    expect(await getTestPrisma().emailChangeRequest.count()).toBe(1);
    expect(await storedRequest()).toMatchObject({
      email: "janos.masik@example.hu",
      tokenHash: hashEmailChangeToken(sentToken(1)),
    });
  });

  it.each(["", "nem-email"])("refuses %j", async (email) => {
    await expect(request(email)).rejects.toThrow(ValidationError);
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("refuses the current address, ignoring case", async () => {
    await expect(request("KOVACS.JANOS@bsstudio.hu")).rejects.toMatchObject({
      details: { email: "Ez a jelenlegi email címed" },
      userMessage: "Ez a jelenlegi email címed",
    });
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("refuses another member's address, ignoring case", async () => {
    await expect(request("Nagy.Anna@bsstudio.hu")).rejects.toMatchObject({
      userMessage: "Ezzel az email címmel már van tag",
    });
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it.each([
    [
      "held before",
      "MEMBER_UPDATED",
      { email: { old: "Anna.Regi@example.hu", new: OTHER_EMAIL } },
    ],
    [
      "was once moved to",
      "MEMBER_UPDATED",
      { email: { old: OTHER_EMAIL, new: "Anna.Regi@example.hu" } },
    ],
    [
      "was created with",
      "MEMBER_CREATED",
      { created: { email: "Anna.Regi@example.hu" } },
    ],
  ] as const)(
    "refuses an address another member %s, ignoring case",
    async (_name, action, diff) => {
      await writeAudit(OTHER_ID, action, diff);

      await expect(request("ANNA.regi@example.hu")).rejects.toMatchObject({
        details: {
          email: "Ezt az email címet korábban egy másik tag használta",
        },
        userMessage: "Ezt az email címet korábban egy másik tag használta",
      });
      expect(mockSendEmail).not.toHaveBeenCalled();
    },
  );

  it("allows an address the member held before", async () => {
    await writeAudit(member.id, "MEMBER_UPDATED", {
      email: { old: "janos.regi@example.hu", new: EMAIL },
    });

    await request("janos.regi@example.hu");

    expect(await storedRequest()).toMatchObject({
      email: "janos.regi@example.hu",
    });
  });

  it("is not confused by another member's unrelated changes", async () => {
    await writeAudit(OTHER_ID, "MEMBER_UPDATED", {
      nickname: { old: null, new: NEW_EMAIL },
    });

    await request(NEW_EMAIL);

    expect(await storedRequest()).not.toBeNull();
  });

  it("refuses an actor with no member row", async () => {
    await expect(
      request(NEW_EMAIL, { id: "no-member-row", role: "MEMBER" }),
    ).rejects.toThrow(NotFoundError);
  });

  it("refuses an archived member", async () => {
    await getTestPrisma().member.update({
      where: { id: member.id },
      data: { archived: true },
    });

    await expect(request(NEW_EMAIL)).rejects.toThrow(ForbiddenError);
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("refuses when the relay is not configured", async () => {
    vi.stubEnv("SMTP_HOST", "");

    await expect(request(NEW_EMAIL)).rejects.toThrow(ValidationError);
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("refuses the sixth request in an hour, naming the minutes to wait", async () => {
    for (let i = 0; i < 5; i++) await request(NEW_EMAIL);

    await expect(request(NEW_EMAIL)).rejects.toMatchObject({
      userMessage: expect.stringMatching(
        /^Túl sok próbálkozás, próbáld újra \d+ perc múlva$/,
      ),
    });
    expect(mockSendEmail).toHaveBeenCalledTimes(5);
  });

  it("does not count a refused request toward the limit", async () => {
    for (let i = 0; i < 5; i++) {
      await expect(request(OTHER_EMAIL)).rejects.toThrow(ValidationError);
    }

    await request(NEW_EMAIL);

    expect(mockSendEmail).toHaveBeenCalledOnce();
  });

  it("leaves an earlier request working when the send fails", async () => {
    await request(NEW_EMAIL);
    const earlier = await storedRequest();
    const failure = new Error("Email error: no route to host");
    mockSendEmail.mockRejectedValueOnce(failure);

    await expect(request("janos.masik@example.hu")).rejects.toMatchObject({
      userMessage:
        "Nem sikerült elküldeni a megerősítő levelet, próbáld újra később",
    });

    expect(await storedRequest()).toEqual(earlier);
    expect(mockCaptureServiceError).toHaveBeenCalledExactlyOnceWith(failure);
  });
});

describe("cancelEmailChange", () => {
  it("deletes the member's own request and no one else's", async () => {
    await request(NEW_EMAIL);
    await request("anna.uj@example.hu", { id: OTHER_ID, role: "MEMBER" });

    await cancelEmailChange(getTestPrisma(), member);

    expect(await getTestPrisma().emailChangeRequest.findMany()).toMatchObject([
      { memberId: OTHER_ID },
    ]);
  });

  it("is not an error with no request", async () => {
    await expect(
      cancelEmailChange(getTestPrisma(), member),
    ).resolves.toBeUndefined();
  });
});

describe("getEmailChangeRequest", () => {
  it("returns the actor's own request without its token", async () => {
    const requested = await request(NEW_EMAIL);

    expect(await getEmailChangeRequest(getTestPrisma(), member)).toEqual(
      requested,
    );
  });

  it("still returns an expired one", async () => {
    const expiresAt = new Date("2026-01-01T12:00:00Z");
    await getTestPrisma().emailChangeRequest.create({
      data: {
        memberId: member.id,
        email: NEW_EMAIL,
        tokenHash: "hash",
        expiresAt,
      },
    });

    expect(await getEmailChangeRequest(getTestPrisma(), member)).toEqual({
      email: NEW_EMAIL,
      expiresAt,
    });
  });

  it("is null with none", async () => {
    expect(await getEmailChangeRequest(getTestPrisma(), member)).toBeNull();
  });
});

describe("emailChangeMailingLists", () => {
  it("is null without the Google Group configured", () => {
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_KEY", "");

    expect(emailChangeMailingLists("MEMBER")).toBeNull();
  });

  it("is the main list for a member", () => {
    expect(emailChangeMailingLists("MEMBER")).toEqual({
      main: MAIN_LIST,
      alumni: null,
    });
  });

  it.each(["ACTIVE_ALUMNI", "ALUMNI"] as const)(
    "is both lists for %s",
    (status) => {
      expect(emailChangeMailingLists(status)).toEqual({
        main: MAIN_LIST,
        alumni: ALUMNI_LIST,
      });
    },
  );

  it("leaves the alumni list out when none is configured", () => {
    vi.stubEnv("GOOGLE_ALUMNI_GROUP_EMAIL", "");

    expect(emailChangeMailingLists("ALUMNI")).toEqual({
      main: MAIN_LIST,
      alumni: null,
    });
  });
});

describe("findEmailChangeByToken", () => {
  function find(token = TOKEN) {
    return findEmailChangeByToken(getTestPrisma(), member, token);
  }

  it("returns the new and current addresses and the lists", async () => {
    await seedRequest();

    expect(await find()).toEqual({
      email: NEW_EMAIL,
      currentEmail: EMAIL,
      lists: { main: MAIN_LIST, alumni: null },
    });
  });

  it("is null for an unknown token", async () => {
    await seedRequest();

    expect(await find("unknown-token")).toBeNull();
  });

  it("is null for an expired request", async () => {
    await seedRequest({ expiresAt: new Date(Date.now() - 1000) });

    expect(await find()).toBeNull();
  });

  it("is null for another member's request", async () => {
    await seedRequest({ memberId: OTHER_ID });

    expect(await find()).toBeNull();
  });
});

describe("confirmEmailChange", () => {
  it("moves the address, deletes the request and audits it as the member", async () => {
    await seedRequest();
    await request("anna.uj@example.hu", { id: OTHER_ID, role: "MEMBER" });

    const result = await confirmChange();

    expect(result).toEqual({ member: await storedMember(), syncErrors: [] });
    expect(result.member.email).toBe(NEW_EMAIL);
    expect(await getTestPrisma().emailChangeRequest.findMany()).toMatchObject([
      { memberId: OTHER_ID },
    ]);
    expect(await getTestPrisma().auditLog.findMany()).toMatchObject([
      {
        actorId: member.id,
        targetId: member.id,
        action: "MEMBER_UPDATED",
        diff: { email: { old: EMAIL, new: NEW_EMAIL } },
      },
    ]);
  });

  it("confirms with the link that was mailed", async () => {
    await request(NEW_EMAIL);

    await confirmChange({}, sentToken());

    expect(await storedMember()).toMatchObject({ email: NEW_EMAIL });
  });

  it("syncs name, email and attributes to Authentik", async () => {
    await seedRequest();

    await confirmChange();

    expect(mockOrchestrateUpdateAttributes).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      member.id,
      {
        name: "János Kovács",
        email: NEW_EMAIL,
        attributes: { first_name: "János", last_name: "Kovács" },
      },
    );
  });

  it("returns a failed Authentik sync as a syncError", async () => {
    await seedRequest();
    mockOrchestrateUpdateAttributes.mockResolvedValue({
      success: false,
      error: "Authentik API error 503",
    });

    expect(await confirmChange()).toMatchObject({
      member: { email: NEW_EMAIL },
      syncErrors: ["Authentik API error 503"],
    });
  });

  it("mails the old address", async () => {
    await seedRequest();

    await confirmChange();

    expect(mockSendEmail).toHaveBeenCalledOnce();
    const [letter] = mockSendEmail.mock.calls[0];
    expect(letter).toMatchObject({
      to: EMAIL,
      subject: "Megváltozott az email címed 🔔",
    });
    expect(letter.html).toContain("Szia János");
    expect(letter.html).toContain(NEW_EMAIL);
  });

  it("reports a notice that fails to send to Sentry only", async () => {
    await seedRequest();
    const failure = new Error("Email error: no route to host");
    mockSendEmail.mockRejectedValue(failure);

    expect(await confirmChange()).toMatchObject({
      member: { email: NEW_EMAIL },
      syncErrors: [],
    });
    expect(mockCaptureServiceError).toHaveBeenCalledExactlyOnceWith(failure);
  });

  it("adds the new address to a member's list", async () => {
    await seedRequest();

    await confirmChange({ addNewToGroup: true });

    expect(mockGroup.mock.calls).toEqual([["add", NEW_EMAIL, MAIN_LIST]]);
  });

  it("removes the old address from a member's list", async () => {
    await seedRequest();

    await confirmChange({ removeOldFromGroup: true });

    expect(mockGroup.mock.calls).toEqual([["remove", EMAIL, MAIN_LIST]]);
  });

  it("swaps an alumnus on both lists, adding before removing", async () => {
    await updateStoredMember({ status: "ALUMNI" });
    await seedRequest();

    await confirmChange({ addNewToGroup: true, removeOldFromGroup: true });

    expect(mockGroup.mock.calls).toEqual([
      ["add", NEW_EMAIL, MAIN_LIST],
      ["add", NEW_EMAIL, ALUMNI_LIST],
      ["remove", EMAIL, MAIN_LIST],
      ["remove", EMAIL, ALUMNI_LIST],
    ]);
  });

  it("touches no list with both options off", async () => {
    await seedRequest();

    await confirmChange();

    expect(await getTestPrisma().syncJob.count()).toBe(0);
  });

  it("touches no list without the Google Group configured", async () => {
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_KEY", "");
    await seedRequest();

    await confirmChange({ addNewToGroup: true, removeOldFromGroup: true });

    expect(await getTestPrisma().syncJob.count()).toBe(0);
  });

  it("keeps the old address on the lists when the new one could not be added", async () => {
    await seedRequest();
    mockGroup.mockRejectedValue(new Error("Permission denied"));

    const result = await confirmChange({
      addNewToGroup: true,
      removeOldFromGroup: true,
    });

    expect(result).toMatchObject({
      member: { email: NEW_EMAIL },
      syncErrors: ["Permission denied"],
    });
    expect(mockGroup.mock.calls).toEqual([["add", NEW_EMAIL, MAIN_LIST]]);
  });

  it("returns a failed removal as a syncError", async () => {
    await seedRequest();
    mockGroup.mockRejectedValue(new Error("Permission denied"));

    expect(await confirmChange({ removeOldFromGroup: true })).toMatchObject({
      member: { email: NEW_EMAIL },
      syncErrors: ["Permission denied"],
    });
  });

  it("refuses malformed options", async () => {
    await seedRequest();

    await expect(confirmChange({ addNewToGroup: "igen" })).rejects.toThrow(
      ValidationError,
    );
    expect(await storedRequest()).not.toBeNull();
  });

  it("refuses an unknown token", async () => {
    await seedRequest();

    await expect(confirmChange({}, "unknown-token")).rejects.toMatchObject(
      INVALID_LINK,
    );
    expect(await storedMember()).toMatchObject({ email: EMAIL });
  });

  it("refuses another member's token and leaves the request", async () => {
    await seedRequest({ memberId: OTHER_ID });

    await expect(confirmChange()).rejects.toMatchObject(INVALID_LINK);

    expect(await storedMember()).toMatchObject({ email: EMAIL });
    expect(await storedMember(OTHER_ID)).toMatchObject({ email: OTHER_EMAIL });
    expect(await getTestPrisma().emailChangeRequest.count()).toBe(1);
  });

  it("refuses an expired token", async () => {
    await seedRequest({ expiresAt: new Date(Date.now() - 1000) });

    await expect(confirmChange()).rejects.toMatchObject(INVALID_LINK);
    expect(await storedMember()).toMatchObject({ email: EMAIL });
  });

  it("refuses a token already used", async () => {
    await seedRequest();
    await confirmChange();

    await expect(confirmChange()).rejects.toMatchObject(INVALID_LINK);
    expect(await getTestPrisma().auditLog.count()).toBe(1);
  });

  it("confirms once when the button is pressed twice at the same time", async () => {
    await seedRequest();

    const results = await Promise.allSettled([
      confirmChange(),
      confirmChange(),
    ]);

    expect(results.map(({ status }) => status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    expect(results).toContainEqual({
      status: "rejected",
      reason: expect.objectContaining(INVALID_LINK),
    });
    expect(await getTestPrisma().auditLog.count()).toBe(1);
    expect(mockSendEmail).toHaveBeenCalledOnce();
  });

  it("refuses a token voided by a newer request", async () => {
    await request(NEW_EMAIL);
    await request("janos.masik@example.hu");

    await expect(confirmChange({}, sentToken())).rejects.toMatchObject(
      INVALID_LINK,
    );
    expect(await storedMember()).toMatchObject({ email: EMAIL });
  });

  it("refuses an address taken since the request", async () => {
    await seedRequest();
    await updateStoredMember({ email: NEW_EMAIL }, OTHER_ID);

    await expect(confirmChange()).rejects.toMatchObject({
      userMessage: "Ezzel az email címmel már van tag",
    });
    expect(await storedMember()).toMatchObject({ email: EMAIL });
  });

  it("refuses an address another member held since the request", async () => {
    await seedRequest();
    await writeAudit(OTHER_ID, "MEMBER_UPDATED", {
      email: { old: NEW_EMAIL, new: OTHER_EMAIL },
    });

    await expect(confirmChange()).rejects.toMatchObject({
      userMessage: "Ezt az email címet korábban egy másik tag használta",
    });
    expect(await storedMember()).toMatchObject({ email: EMAIL });
  });

  it("refuses an archived member", async () => {
    await seedRequest();
    await updateStoredMember({ archived: true });

    await expect(confirmChange()).rejects.toThrow(ForbiddenError);
    expect(await storedMember()).toMatchObject({ email: EMAIL });
  });

  it("only deletes the request when the address is already current, ignoring case", async () => {
    await seedRequest();
    const current = await updateStoredMember({ email: "Janos.Uj@example.hu" });

    const result = await confirmChange({
      addNewToGroup: true,
      removeOldFromGroup: true,
    });

    expect(result).toEqual({ member: current, syncErrors: [] });
    expect(await storedRequest()).toBeNull();
    expect(await storedMember()).toEqual(current);
    expect(await getTestPrisma().auditLog.count()).toBe(0);
    expect(mockOrchestrateUpdateAttributes).not.toHaveBeenCalled();
    expect(mockGroup).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});
