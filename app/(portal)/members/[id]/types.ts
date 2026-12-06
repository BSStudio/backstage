import type { MembershipStatus } from "@/app/generated/prisma/client";
import type { PendingEmailChange } from "@/lib/services/email-change";

export type MemberData = {
  id: string;
  firstName: string;
  lastName: string;
  nickname: string | null;
  email: string;
  mobile: string | null;
  university: string | null;
  major: string | null;
  dormRoom: string | null;
  status: MembershipStatus;
  archived: boolean;
};

export type RoleData = {
  label: string;
  authentikGroupIds: string[];
} | null;

/** Null when the viewer does not change the address through a confirmation. */
export type EmailChangeData = { pending: PendingEmailChange | null } | null;

export type AuthentikGroupOption = {
  authentikGroupId: string;
  displayName: string;
};
