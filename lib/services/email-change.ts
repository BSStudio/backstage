import { z } from "zod";
import type {
  Member,
  MembershipStatus,
  PrismaClient,
} from "@/app/generated/prisma/client";
import { absoluteAppUrl } from "@/lib/app-url";
import { renderEmailChanged } from "@/lib/email/email-changed";
import { renderEmailConfirmation } from "@/lib/email/email-confirmation";
import { isEmailConfigured, sendEmail } from "@/lib/email/smtp";
import {
  EMAIL_CHANGE_VALID_MINUTES,
  emailChangeConfirmPath,
  hashEmailChangeToken,
  mintEmailChangeToken,
} from "@/lib/email-change";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import {
  getAlumniGroupEmail,
  getGroupEmail,
  isGoogleGroupConfigured,
} from "@/lib/google/client";
import { captureServiceError } from "@/lib/observability/capture";
import type { Actor } from "@/lib/permissions";
import { createRateLimiter } from "@/lib/rate-limit";
import {
  ConfirmEmailChangeSchema,
  RequestEmailChangeSchema,
} from "@/lib/services/member-schemas";
import { ensureEmailIsFree } from "@/lib/services/members";
import {
  buildAuthentikAttributes,
  orchestrateUpdateAttributes,
} from "@/lib/sync/authentik/orchestrators";
import { collectSyncErrors, type SyncResult } from "@/lib/sync/executor";
import {
  orchestrateAddToAlumniGroup,
  orchestrateAddToGoogleGroup,
  orchestrateRemoveFromAlumniGroup,
  orchestrateRemoveFromGoogleGroup,
} from "@/lib/sync/google/orchestrators";
import { isAlumniStatus } from "@/types";

// The letter goes to an address nobody has confirmed, so a stranger's mailbox must not be floodable.
const requestLimiter = createRateLimiter({ limit: 5, windowMs: 60 * 60_000 });

export interface PendingEmailChange {
  email: string;
  expiresAt: Date;
}

export interface EmailChangeMailingLists {
  main: string;
  alumni: string | null;
}

/** What the confirmation page shows before the member confirms. */
export interface ConfirmableEmailChange {
  email: string;
  currentEmail: string;
  lists: EmailChangeMailingLists | null;
}

function refusal(message: string): ValidationError {
  return new ValidationError({ email: message }, message);
}

function invalidLink(): ValidationError {
  return refusal("A megerősítő link érvénytelen vagy lejárt");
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

// Alumni stay on the main list by design, so the status picks the lists without reading the group.
export function emailChangeMailingLists(
  status: MembershipStatus,
): EmailChangeMailingLists | null {
  if (!isGoogleGroupConfigured()) return null;
  return {
    main: getGroupEmail(),
    alumni: isAlumniStatus(status) ? getAlumniGroupEmail() : null,
  };
}

function findConfirmable(prisma: PrismaClient, actor: Actor, token: string) {
  return prisma.emailChangeRequest.findUnique({
    where: {
      tokenHash: hashEmailChangeToken(token),
      memberId: actor.id,
      expiresAt: { gt: new Date() },
    },
    include: { member: true },
  });
}

export async function findEmailChangeByToken(
  prisma: PrismaClient,
  actor: Actor,
  token: string,
): Promise<ConfirmableEmailChange | null> {
  const request = await findConfirmable(prisma, actor, token);
  if (!request) return null;

  return {
    email: request.email,
    currentEmail: request.member.email,
    lists: emailChangeMailingLists(request.member.status),
  };
}

async function updateMailingLists(
  prisma: PrismaClient,
  member: Member,
  oldEmail: string,
  options: z.infer<typeof ConfirmEmailChangeSchema>,
): Promise<SyncResult[]> {
  const lists = emailChangeMailingLists(member.status);
  if (!lists) return [];

  const added: SyncResult[] = [];
  if (options.addNewToGroup) {
    added.push(
      await orchestrateAddToGoogleGroup(prisma, member.id, member.email),
    );
    if (lists.alumni) {
      added.push(
        await orchestrateAddToAlumniGroup(prisma, member.id, member.email),
      );
    }
  }

  // Removing after a failed add would leave the member on no list.
  const removed: SyncResult[] = [];
  if (options.removeOldFromGroup && added.every((result) => result.success)) {
    removed.push(
      await orchestrateRemoveFromGoogleGroup(prisma, member.id, oldEmail),
    );
    if (lists.alumni) {
      removed.push(
        await orchestrateRemoveFromAlumniGroup(prisma, member.id, oldEmail),
      );
    }
  }

  return [...added, ...removed];
}

export async function confirmEmailChange(
  prisma: PrismaClient,
  actor: Actor,
  token: string,
  options: unknown,
): Promise<{ member: Member; syncErrors: string[] }> {
  const parsed = ConfirmEmailChangeSchema.safeParse(options);
  if (!parsed.success) throw new ValidationError(z.treeifyError(parsed.error));

  const request = await findConfirmable(prisma, actor, token);
  if (!request) throw invalidLink();
  const { member, email, tokenHash } = request;
  if (member.archived) throw new ForbiddenError();

  // A leader may have set it in the meantime.
  if (email.toLowerCase() === member.email.toLowerCase()) {
    await prisma.emailChangeRequest.deleteMany({ where: { tokenHash } });
    return { member, syncErrors: [] };
  }
  await ensureEmailIsFree(prisma, email, member.id);
  await ensureEmailNeverHeldByOthers(prisma, email, member.id);

  const updated = await prisma.$transaction(async (tx) => {
    // Deleting it claims the token, so confirming twice at once cannot land twice.
    const { count } = await tx.emailChangeRequest.deleteMany({
      where: { tokenHash },
    });
    if (count === 0) throw invalidLink();

    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        targetId: member.id,
        action: "MEMBER_UPDATED",
        diff: { email: { old: member.email, new: email } },
      },
    });
    return tx.member.update({ where: { id: member.id }, data: { email } });
  });

  const results = [
    await orchestrateUpdateAttributes(prisma, updated.id, {
      name: `${updated.firstName} ${updated.lastName}`.trim(),
      email,
      attributes: buildAuthentikAttributes(updated),
    }),
    ...(await updateMailingLists(prisma, updated, member.email, parsed.data)),
  ];

  // The member cannot act on a failure here, so it is not a sync error.
  try {
    await sendEmail({
      to: member.email,
      ...renderEmailChanged({ firstName: updated.firstName, email }),
    });
  } catch (error) {
    captureServiceError(error);
  }

  return { member: updated, syncErrors: collectSyncErrors(results) };
}
