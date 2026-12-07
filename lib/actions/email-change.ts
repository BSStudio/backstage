"use server";

import { revalidatePath } from "next/cache";
import {
  type ActionResult,
  mapActionError,
  UNAUTHORIZED,
} from "@/lib/actions/result";
import { revalidateMembers } from "@/lib/actions/revalidate";
import prisma from "@/lib/prisma";
import {
  cancelEmailChange,
  confirmEmailChange,
  type PendingEmailChange,
  requestEmailChange,
} from "@/lib/services/email-change";
import { sessionActor } from "@/lib/session";

export async function requestEmailChangeAction(
  input: Record<string, unknown>,
): Promise<ActionResult<PendingEmailChange>> {
  const actor = await sessionActor();
  if (!actor) return UNAUTHORIZED;

  try {
    const pending = await requestEmailChange(prisma, actor, input);
    revalidatePath(`/members/${actor.id}`);
    return { success: true, data: pending };
  } catch (error) {
    return mapActionError(error, { validation: "Érvénytelen email cím" });
  }
}

export async function cancelEmailChangeAction(): Promise<ActionResult<null>> {
  const actor = await sessionActor();
  if (!actor) return UNAUTHORIZED;

  await cancelEmailChange(prisma, actor);
  revalidatePath(`/members/${actor.id}`);
  return { success: true, data: null };
}

export async function confirmEmailChangeAction(
  token: string,
  options: Record<string, unknown>,
): Promise<ActionResult<{ memberId: string }>> {
  const actor = await sessionActor();
  if (!actor) return UNAUTHORIZED;

  try {
    const { member, syncErrors } = await confirmEmailChange(
      prisma,
      actor,
      token,
      options,
    );
    revalidateMembers(member.id);
    return { success: true, data: { memberId: member.id }, syncErrors };
  } catch (error) {
    return mapActionError(error);
  }
}
