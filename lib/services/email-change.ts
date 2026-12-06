import { z } from "zod";
import type { PrismaClient } from "@/app/generated/prisma/client";
import { absoluteAppUrl } from "@/lib/app-url";
import { renderEmailConfirmation } from "@/lib/email/email-confirmation";
import { isEmailConfigured, sendEmail } from "@/lib/email/smtp";
import {
  EMAIL_CHANGE_VALID_MINUTES,
  emailChangeConfirmPath,
  hashEmailChangeToken,
  mintEmailChangeToken,
} from "@/lib/email-change";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { captureServiceError } from "@/lib/observability/capture";
import type { Actor } from "@/lib/permissions";
import { createRateLimiter } from "@/lib/rate-limit";
import { RequestEmailChangeSchema } from "@/lib/services/member-schemas";
import { ensureEmailIsFree } from "@/lib/services/members";

// The letter goes to an address nobody has confirmed, so a stranger's mailbox must not be floodable.
const requestLimiter = createRateLimiter({ limit: 5, windowMs: 60 * 60_000 });

export interface PendingEmailChange {
  email: string;
  expiresAt: Date;
}

function refusal(message: string): ValidationError {
  return new ValidationError({ email: message }, message);
}

// The studio's other applications may still know a past holder by the address.
async function ensureEmailNeverHeldByOthers(
  prisma: PrismaClient,
  email: string,
  memberId: string,
): Promise<void> {
  // Raw because Prisma's JSON filters cannot ignore letter case.
  const held = await prisma.$queryRaw<unknown[]>`
    SELECT 1 FROM "AuditLog"
    WHERE "targetId" <> ${memberId}
      AND action IN ('MEMBER_CREATED', 'MEMBER_UPDATED')
      AND lower(${email}) IN (
        lower(diff #>> '{email,old}'),
        lower(diff #>> '{email,new}'),
        lower(diff #>> '{created,email}')
      )
    LIMIT 1`;
  if (held.length > 0) {
    throw refusal("Ezt az email címet korábban egy másik tag használta");
  }
}

export async function requestEmailChange(
  prisma: PrismaClient,
  actor: Actor,
  input: unknown,
): Promise<PendingEmailChange> {
  const parsed = RequestEmailChangeSchema.safeParse(input);
  if (!parsed.success) throw new ValidationError(z.treeifyError(parsed.error));
  const { email } = parsed.data;

  const member = await prisma.member.findUnique({
    where: { id: actor.id },
    select: { firstName: true, email: true, archived: true },
  });
  if (!member) throw new NotFoundError();
  if (member.archived) throw new ForbiddenError();

  if (!isEmailConfigured()) {
    throw refusal(
      "A levélküldés nincs beállítva, így most nem módosítható az email cím",
    );
  }
  if (email.toLowerCase() === member.email.toLowerCase()) {
    throw refusal("Ez a jelenlegi email címed");
  }
  await ensureEmailIsFree(prisma, email, actor.id);
  await ensureEmailNeverHeldByOthers(prisma, email, actor.id);

  const { allowed, retryAfterSeconds } = requestLimiter.consume(actor.id);
  if (!allowed) {
    const minutes = Math.ceil(retryAfterSeconds / 60);
    throw refusal(`Túl sok próbálkozás, próbáld újra ${minutes} perc múlva`);
  }

  const token = mintEmailChangeToken();
  const { subject, html, text } = renderEmailConfirmation({
    firstName: member.firstName,
    confirmUrl: absoluteAppUrl(emailChangeConfirmPath(token)),
    validForMinutes: EMAIL_CHANGE_VALID_MINUTES,
  });

  // Sent before the row is written, so a failure leaves an earlier request and its link working.
  try {
    await sendEmail({ to: email, subject, html, text });
  } catch (error) {
    captureServiceError(error);
    throw refusal(
      "Nem sikerült elküldeni a megerősítő levelet, próbáld újra később",
    );
  }

  const request = {
    email,
    tokenHash: hashEmailChangeToken(token),
    expiresAt: new Date(Date.now() + EMAIL_CHANGE_VALID_MINUTES * 60_000),
  };
  return prisma.emailChangeRequest.upsert({
    where: { memberId: actor.id },
    create: { memberId: actor.id, ...request },
    update: request,
    select: { email: true, expiresAt: true },
  });
}

export async function cancelEmailChange(
  prisma: PrismaClient,
  actor: Actor,
): Promise<void> {
  await prisma.emailChangeRequest.deleteMany({ where: { memberId: actor.id } });
}

export async function getEmailChangeRequest(
  prisma: PrismaClient,
  actor: Actor,
): Promise<PendingEmailChange | null> {
  return prisma.emailChangeRequest.findUnique({
    where: { memberId: actor.id },
    select: { email: true, expiresAt: true },
  });
}
