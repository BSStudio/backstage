import type {
  PrismaClient,
  SyncOperation,
  SyncTarget,
} from "@/app/generated/prisma/client";
import { Prisma } from "@/app/generated/prisma/client";
import { captureSyncJobFailure } from "@/lib/observability/capture";
import { activeDirectoryHandlers } from "./active-directory/operations";
import { authentikHandlers } from "./authentik/operations";
import { emailHandlers } from "./email/operations";
import { googleGroupHandlers } from "./google/operations";
import { websiteHandlers } from "./website/operations";

export type OperationHandler = (
  payload: Record<string, unknown>,
  memberId: string,
  prisma: PrismaClient,
  jobId: string,
) => Promise<unknown>;

export type OperationHandlers = Partial<
  Record<SyncOperation, OperationHandler>
>;

const HANDLERS_BY_TARGET: Record<SyncTarget, OperationHandlers> = {
  AUTHENTIK: authentikHandlers,
  WEBSITE: websiteHandlers,
  GOOGLE_GROUP: googleGroupHandlers,
  ACTIVE_DIRECTORY: activeDirectoryHandlers,
  EMAIL: emailHandlers,
};

export type SyncResult =
  | { success: true; result: unknown }
  | { success: false; error: string };

export function collectSyncErrors(results: SyncResult[]): string[] {
  return results
    .filter((r): r is Extract<SyncResult, { success: false }> => !r.success)
    .map((r) => r.error);
}

// Every external mutation goes through here: the row is written first, so a call that was
// never attempted is as visible as one that failed. A skip reason means no handler runs and
// `attempts` stays 0 — the target decides when that applies.
export async function runSyncJob(
  prisma: PrismaClient,
  job: {
    target: SyncTarget;
    operation: SyncOperation;
    memberId: string;
    payload: object;
  },
  skipReason?: string,
): Promise<SyncResult> {
  if (skipReason) {
    await prisma.syncJob.create({
      data: { ...job, status: "SKIPPED", result: { reason: skipReason } },
    });
    return { success: true, result: null };
  }

  const created = await prisma.syncJob.create({ data: job });
  return executeSyncJob(prisma, created.id);
}

export async function executeSyncJob(
  prisma: PrismaClient,
  jobId: string,
): Promise<SyncResult> {
  const job = await prisma.syncJob.findUnique({ where: { id: jobId } });
  if (!job) throw new Error(`SyncJob not found: ${jobId}`);

  const handler = HANDLERS_BY_TARGET[job.target]?.[job.operation];
  /* v8 ignore next 5 -- defense in depth; orchestrators only create jobs for registered target/operation pairs */
  if (!handler) {
    throw new Error(`No handler registered for ${job.target}/${job.operation}`);
  }

  await prisma.syncJob.update({
    where: { id: jobId },
    data: { status: "IN_PROGRESS", attempts: { increment: 1 } },
  });

  try {
    const payload = job.payload as Record<string, unknown>;
    const result = await handler(payload, job.memberId, prisma, jobId);
    await prisma.syncJob.update({
      where: { id: jobId },
      data: {
        status: "SUCCESS",
        result: result == null ? Prisma.JsonNull : (result as object),
      },
    });
    return { success: true, result };
  } catch (error) {
    const message = (error as Error).message;
    await prisma.syncJob.update({
      where: { id: jobId },
      data: { status: "FAILED", result: { error: message } },
    });
    captureSyncJobFailure(error, {
      jobId,
      memberId: job.memberId,
      target: job.target,
      operation: job.operation,
      attempts: job.attempts + 1,
    });
    return { success: false, error: message };
  }
}
