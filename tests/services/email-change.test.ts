import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditAction } from "@/app/generated/prisma/client";
import { getTestPrisma } from "../setup";

const { mockSendEmail, mockCaptureServiceError } = vi.hoisted(() => ({
  mockSendEmail: vi.fn(),
  mockCaptureServiceError: vi.fn(),
}));

vi.mock("@/lib/email/smtp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email/smtp")>()),
  sendEmail: mockSendEmail,
}));

vi.mock("@/lib/observability/capture", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/observability/capture")>()),
  captureServiceError: mockCaptureServiceError,
}));

import { hashEmailChangeToken } from "@/lib/email-change";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Actor } from "@/lib/permissions";
import {
  cancelEmailChange,
  getEmailChangeRequest,
  requestEmailChange,
} from "@/lib/services/email-change";

const EMAIL = "kovacs.janos@bsstudio.hu";
const NEW_EMAIL = "janos.uj@example.hu";
const OTHER_ID = "other-member-id";
const OTHER_EMAIL = "nagy.anna@bsstudio.hu";

let member: Actor;

beforeEach(async () => {
  vi.clearAllMocks();
  mockSendEmail.mockResolvedValue({
    messageId: "<abc@bsstudio.hu>",
    response: "250 2.0.0 OK",
  });
  vi.stubEnv("APP_URL", "https://backstage.example.hu");
  vi.stubEnv("SMTP_HOST", "smtp.example.hu");
  vi.stubEnv("SMTP_FROM", "BSS <noreply@example.hu>");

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
