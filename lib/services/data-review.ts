import type { PrismaClient } from "@/app/generated/prisma/client";
import { isDataReviewEligible, isDataReviewPending } from "@/lib/data-review";
import { NotFoundError } from "@/lib/errors";
import {
  type Actor,
  ensureCanAdminister,
  ensureCanViewAdminArea,
} from "@/lib/permissions";
import { orchestrateSendDataReviewEmail } from "@/lib/sync/email/orchestrators";
import { collectSyncErrors, type SyncResult } from "@/lib/sync/executor";

interface DataReviewRound {
  id: string;
  startedAt: Date;
}

// The audit entry is the round: nothing else records when one started.
async function currentRound(
  prisma: PrismaClient,
): Promise<DataReviewRound | null> {
  const entry = await prisma.auditLog.findFirst({
    where: { action: "DATA_REVIEW_STARTED" },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true },
  });
  return entry ? { id: entry.id, startedAt: entry.createdAt } : null;
}

export async function getDataReviewOverview(
  prisma: PrismaClient,
  actor: Actor,
) {
  ensureCanViewAdminArea(actor);

  const [round, members] = await Promise.all([
    currentRound(prisma),
    prisma.member.findMany({
      where: { archived: false },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        status: true,
        archived: true,
        createdAt: true,
        dataValidatedAt: true,
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
  ]);

  const startedAt = round?.startedAt ?? null;
  const rows = members.filter(isDataReviewEligible).map((member) => ({
    ...member,
    pending: isDataReviewPending(member, startedAt),
  }));

  // Pending first; the sort is stable, so each group keeps the name order.
  return {
    round,
    members: rows.sort((a, b) => Number(b.pending) - Number(a.pending)),
  };
}

// No guard: an actor only ever reads their own row.
export async function getOwnDataReview(prisma: PrismaClient, actor: Actor) {
  const [round, member] = await Promise.all([
    currentRound(prisma),
    prisma.member.findUnique({ where: { id: actor.id } }),
  ]);
  if (!round || !member || !isDataReviewPending(member, round.startedAt)) {
    return null;
  }

  return {
    roundId: round.id,
    member: {
      id: member.id,
      firstName: member.firstName,
      lastName: member.lastName,
      nickname: member.nickname,
      email: member.email,
      mobile: member.mobile,
      university: member.university,
      major: member.major,
      dormRoom: member.dormRoom,
      avatarUrl: member.avatarUrl,
    },
  };
}

export async function confirmOwnData(prisma: PrismaClient, actor: Actor) {
  const member = await prisma.member.findUnique({
    where: { id: actor.id },
    select: { dataValidatedAt: true },
  });
  if (!member) throw new NotFoundError();

  const now = new Date();
  await prisma.$transaction([
    prisma.member.update({
      where: { id: actor.id },
      data: { dataValidatedAt: now },
    }),
    prisma.auditLog.create({
      data: {
        actorId: actor.id,
        targetId: actor.id,
        action: "DATA_VALIDATED",
        diff: {
          dataValidatedAt: {
            old: member.dataValidatedAt?.toISOString() ?? null,
            new: now.toISOString(),
          },
        },
      },
    }),
  ]);

  return { dataValidatedAt: now };
}

export async function startDataReview(prisma: PrismaClient, actor: Actor) {
  ensureCanAdminister(actor);

  const members = (
    await prisma.member.findMany({
      where: { archived: false },
      select: { id: true, status: true, archived: true },
    })
  ).filter(isDataReviewEligible);

  const entry = await prisma.auditLog.create({
    data: {
      actorId: actor.id,
      action: "DATA_REVIEW_STARTED",
      diff: { members: members.length },
    },
  });

  // Sequential on purpose: one relay connection at a time.
  const results: SyncResult[] = [];
  for (const member of members) {
    results.push(await orchestrateSendDataReviewEmail(prisma, member.id));
  }

  return {
    startedAt: entry.createdAt,
    recipients: members.length,
    // A skipped letter succeeds with a null result.
    sent: results.filter((r) => r.success && r.result !== null).length,
    // A relay that is down fails every letter with the same message.
    syncErrors: [...new Set(collectSyncErrors(results))],
  };
}
