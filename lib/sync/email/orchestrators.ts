import type { PrismaClient } from "@/app/generated/prisma/client";
import { isEmailConfigured } from "@/lib/email/smtp";
import {
  NOT_CONFIGURED_REASON,
  WELCOME_EMAIL_DECLINED_REASON,
} from "@/lib/sync-jobs";
import type { WelcomeEmailOutcome } from "@/types";
import { runSyncJob, type SyncResult } from "../executor";

export async function orchestrateSendWelcomeEmail(
  prisma: PrismaClient,
  memberId: string,
  username: string,
  requested: boolean,
): Promise<SyncResult> {
  return runSyncJob(
    prisma,
    {
      target: "EMAIL",
      operation: "SEND_WELCOME_EMAIL",
      memberId,
      payload: { username },
    },
    skipReason(requested),
  );
}

export async function orchestrateSendDataReviewEmail(
  prisma: PrismaClient,
  memberId: string,
): Promise<SyncResult> {
  return runSyncJob(
    prisma,
    {
      target: "EMAIL",
      operation: "SEND_DATA_REVIEW_EMAIL",
      memberId,
      payload: {},
    },
    isEmailConfigured() ? undefined : NOT_CONFIGURED_REASON,
  );
}

// A skipped job resolves with a null result; a delivered one with the relay's answer.
export function welcomeEmailOutcome(result: SyncResult): WelcomeEmailOutcome {
  if (!result.success) return "failed";
  return result.result === null ? "skipped" : "sent";
}

function skipReason(requested: boolean): string | undefined {
  if (!requested) return WELCOME_EMAIL_DECLINED_REASON;
  return isEmailConfigured() ? undefined : NOT_CONFIGURED_REASON;
}
