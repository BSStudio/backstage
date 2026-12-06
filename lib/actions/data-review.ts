"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import {
  type ActionResult,
  FORBIDDEN,
  mapActionError,
  UNAUTHORIZED,
} from "@/lib/actions/result";
import {
  DATA_REVIEW_DISMISSED_COOKIE,
  dataReviewDismissal,
} from "@/lib/data-review";
import { canAdminister } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { confirmOwnData, startDataReview } from "@/lib/services/data-review";
import { getSession, permittedActor, sessionActor } from "@/lib/session";

export async function startDataReviewAction(): Promise<
  ActionResult<{ recipients: number; sent: number }>
> {
  const actor = await permittedActor(canAdminister);
  if (!actor) return FORBIDDEN;

  try {
    const { recipients, sent, syncErrors } = await startDataReview(
      prisma,
      actor,
    );
    revalidatePath("/admin/data-review");
    return { success: true, data: { recipients, sent }, syncErrors };
  } catch (error) {
    return mapActionError(error);
  }
}

export async function confirmOwnDataAction(): Promise<ActionResult<null>> {
  const actor = await sessionActor();
  if (!actor) return UNAUTHORIZED;

  try {
    await confirmOwnData(prisma, actor);
    revalidatePath("/admin/data-review");
    return { success: true, data: null };
  } catch (error) {
    return mapActionError(error);
  }
}

export async function dismissDataReviewAction(
  roundId: unknown,
): Promise<ActionResult<null>> {
  const session = await getSession();
  if (!session) return UNAUTHORIZED;

  const parsed = z.string().trim().min(1).safeParse(roundId);
  if (!parsed.success) return { success: false, error: "Érvénytelen adatok" };

  (await cookies()).set(
    DATA_REVIEW_DISMISSED_COOKIE,
    dataReviewDismissal(parsed.data, session.session.id),
    { httpOnly: true, sameSite: "lax" },
  );
  return { success: true, data: null };
}
