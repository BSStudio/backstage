"use server";

import { revalidatePath } from "next/cache";
import {
  type ActionResult,
  FORBIDDEN,
  mapActionError,
} from "@/lib/actions/result";
import { type AgentInstall, agentInstallCommand } from "@/lib/agent-install";
import { canManageComputers } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import {
  createComputer,
  deleteComputer,
  issueInstallCode,
  updateComputer,
} from "@/lib/services/computers";
import { permittedActor } from "@/lib/session";

// The dashboard lists the same machines.
function revalidateComputers() {
  revalidatePath("/computers");
  revalidatePath("/");
}

export async function createComputerAction(
  input: Record<string, unknown>,
): Promise<ActionResult<AgentInstall>> {
  const actor = await permittedActor(canManageComputers);
  if (!actor) return FORBIDDEN;

  try {
    const { name, code } = await createComputer(prisma, input, actor);
    revalidateComputers();
    return {
      success: true,
      data: { name, command: agentInstallCommand(code) },
    };
  } catch (error) {
    return mapActionError(error, {
      validation: "Érvénytelen számítógépadatok",
    });
  }
}

export async function issueInstallCodeAction(
  id: string,
): Promise<ActionResult<AgentInstall>> {
  const actor = await permittedActor(canManageComputers);
  if (!actor) return FORBIDDEN;

  try {
    const { name, code } = await issueInstallCode(prisma, id, actor);
    return {
      success: true,
      data: { name, command: agentInstallCommand(code) },
    };
  } catch (error) {
    return mapActionError(error);
  }
}

export async function updateComputerAction(
  id: string,
  input: Record<string, unknown>,
): Promise<ActionResult<{ name: string }>> {
  const actor = await permittedActor(canManageComputers);
  if (!actor) return FORBIDDEN;

  try {
    const { name } = await updateComputer(prisma, id, input, actor);
    revalidateComputers();
    return { success: true, data: { name } };
  } catch (error) {
    return mapActionError(error, {
      validation: "Érvénytelen számítógépadatok",
    });
  }
}

export async function deleteComputerAction(
  id: string,
): Promise<ActionResult<null>> {
  const actor = await permittedActor(canManageComputers);
  if (!actor) return FORBIDDEN;

  try {
    await deleteComputer(prisma, id, actor);
    revalidateComputers();
    return { success: true, data: null };
  } catch (error) {
    return mapActionError(error);
  }
}
