"use server";

import { revalidatePath } from "next/cache";
import {
  type ActionResult,
  FORBIDDEN,
  mapActionError,
} from "@/lib/actions/result";
import { canAdminister } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { startDataReview } from "@/lib/services/data-review";
import { permittedActor } from "@/lib/session";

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
