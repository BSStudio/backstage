import type { MembershipStatus } from "@/app/generated/prisma/client";
import { hasAuthentikAccount, isAlumniStatus } from "@/types";

export interface DataReviewSubject {
  id: string;
  status: MembershipStatus;
  archived: boolean;
  createdAt: Date;
  dataValidatedAt: Date | null;
}

// A member with no Authentik account cannot log in to confirm anything.
export function isDataReviewEligible(
  member: Pick<DataReviewSubject, "id" | "status" | "archived">,
): boolean {
  return (
    !member.archived &&
    !isAlumniStatus(member.status) &&
    hasAuthentikAccount(member.id)
  );
}

export function isDataReviewPending(
  member: DataReviewSubject,
  roundStartedAt: Date | null,
): boolean {
  if (roundStartedAt === null || !isDataReviewEligible(member)) return false;
  // Someone who joined after the round started was never asked.
  if (member.createdAt >= roundStartedAt) return false;
  return (
    member.dataValidatedAt === null || member.dataValidatedAt < roundStartedAt
  );
}
