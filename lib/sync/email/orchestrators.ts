import type { PrismaClient } from "@/app/generated/prisma/client";
import { isEmailConfigured } from "@/lib/email/smtp";
import {
  NOT_CONFIGURED_REASON,
  WELCOME_EMAIL_DECLINED_REASON,
} from "@/lib/sync-jobs";
import { runSyncJob, type SyncResult } from "../executor";

// Skipped rather than failed, and the row still written, so the member's history says why no
// letter went out.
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

function skipReason(requested: boolean): string | undefined {
  if (!requested) return WELCOME_EMAIL_DECLINED_REASON;
  return isEmailConfigured() ? undefined : NOT_CONFIGURED_REASON;
}
