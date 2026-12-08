import { z } from "zod";
import type {
  Computer,
  ComputerKind,
  PrismaClient,
} from "@/app/generated/prisma/client";
import {
  type ComputerStatus,
  computerStatus,
  formatComputerName,
} from "@/lib/computers";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { type Actor, ensureCanManageComputers } from "@/lib/permissions";
import { buildRdpFile, isRdpConfigured } from "@/lib/rdp";
import {
  ComputerIdSchema,
  type ComputerMetadata,
  ComputerMetadataSchema,
  PingComputerSchema,
  UpdateComputerSchema,
} from "./computer-schemas";

export type { ComputerMetadata } from "./computer-schemas";
export {
  ComputerIdSchema,
  ComputerMetadataSchema,
  PingComputerSchema,
} from "./computer-schemas";

export interface ComputerView {
  id: string;
  name: string;
  kind: ComputerKind;
  status: ComputerStatus;
  lastSeenAt: Date;
  metadata: ComputerMetadata;
}

// Re-parsed rather than cast, so a row written by an older agent is still readable.
function readMetadata(computer: Computer): ComputerMetadata {
  return ComputerMetadataSchema.catch({}).parse(computer.metadata);
}

function toView(computer: Computer, now: Date): ComputerView {
  return {
    id: computer.id,
    name: computer.name,
    kind: computer.kind,
    status: computerStatus(computer.lastSeenAt, now),
    lastSeenAt: computer.lastSeenAt,
    metadata: readMetadata(computer),
  };
}

/** Every member may see which workstations are free, so this takes no actor. */
export async function listComputers(
  prisma: PrismaClient,
  now: Date = new Date(),
): Promise<ComputerView[]> {
  const computers = await prisma.computer.findMany({
    orderBy: { id: "asc" },
  });
  return computers.map((computer) => toView(computer, now));
}

// Sessions on the other computers never time out, so a signed-in user says nothing about
// whether anyone is there.
function withoutOccupancy({
  loggedInUser: _loggedInUser,
  locked: _locked,
  ...metadata
}: ComputerMetadata): ComputerMetadata {
  return metadata;
}

export async function recordComputerPing(
  prisma: PrismaClient,
  id: string,
  input: unknown,
  agent: { sub: string },
): Promise<{ computer: Computer; registered: boolean }> {
  const parsedId = ComputerIdSchema.safeParse(id);
  if (!parsedId.success)
    throw new ValidationError(z.treeifyError(parsedId.error));

  const parsed = PingComputerSchema.safeParse(input);
  if (!parsed.success) throw new ValidationError(z.treeifyError(parsed.error));

  const existing = await prisma.computer.findUnique({
    where: { id: parsedId.data },
  });

  // Every agent token sits on a machine members can walk up to, so the first account to
  // claim an id owns it — one lifted off a workstation cannot rewrite another's status.
  if (existing && existing.agentSub !== agent.sub) {
    throw new ForbiddenError("Computer is claimed by another agent");
  }

  const { metadata } = parsed.data;
  const data = {
    metadata:
      existing?.kind === "OTHER" ? withoutOccupancy(metadata) : metadata,
    lastSeenAt: new Date(),
  };

  // agentSub is written on create only: the read above and this write are not one
  // transaction, so an update branch that reset it would hand ownership to whichever
  // agent raced in second.
  const computer = await prisma.computer.upsert({
    where: { id: parsedId.data },
    create: {
      id: parsedId.data,
      name: formatComputerName(parsedId.data),
      agentSub: agent.sub,
      ...data,
    },
    update: data,
  });

  return { computer, registered: existing === null };
}

export async function updateComputer(
  prisma: PrismaClient,
  id: string,
  input: unknown,
  actor: Actor,
): Promise<Computer> {
  ensureCanManageComputers(actor);

  const computer = await prisma.computer.findUnique({ where: { id } });
  if (!computer) throw new NotFoundError();

  const parsed = UpdateComputerSchema.safeParse(input);
  if (!parsed.success) throw new ValidationError(z.treeifyError(parsed.error));

  const name = parsed.data.name ?? computer.name;
  const kind = parsed.data.kind ?? computer.kind;

  const diff = {
    ...(name !== computer.name && { name: { old: computer.name, new: name } }),
    ...(kind !== computer.kind && { kind: { old: computer.kind, new: kind } }),
  };
  if (Object.keys(diff).length === 0) return computer;

  return prisma.$transaction(async (tx) => {
    const updated = await tx.computer.update({
      where: { id },
      data: {
        name,
        kind,
        ...(kind === "OTHER" && {
          metadata: withoutOccupancy(readMetadata(computer)),
        }),
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        targetLabel: name,
        action: "COMPUTER_UPDATED",
        diff,
      },
    });
    return updated;
  });
}

/** Not permanent: the machine comes back the next time its agent pings. */
export async function deleteComputer(
  prisma: PrismaClient,
  id: string,
  actor: Actor,
) {
  ensureCanManageComputers(actor);

  const computer = await prisma.computer.findUnique({ where: { id } });
  if (!computer) throw new NotFoundError();

  const { name } = computer;

  await prisma.$transaction([
    prisma.computer.delete({ where: { id } }),
    prisma.auditLog.create({
      data: {
        actorId: actor.id,
        targetLabel: name,
        action: "COMPUTER_DELETED",
        diff: { name: { old: name, new: null } } as object,
      },
    }),
  ]);

  return { deleted: true };
}

/** Takes no actor for the same reason `listComputers` does not: any member may sit down at one. */
export async function buildComputerRdp(
  prisma: PrismaClient,
  id: string,
  username: string | null,
): Promise<{ filename: string; content: string }> {
  // A deployment with no workstation DNS configured has no such endpoint to speak of.
  if (!isRdpConfigured()) throw new NotFoundError();

  const computer = await prisma.computer.findUnique({
    where: { id },
    select: { id: true, kind: true },
  });
  if (computer?.kind !== "EDITING") throw new NotFoundError();

  return {
    // Not the name: a header value cannot carry every Hungarian letter.
    filename: `${formatComputerName(computer.id)}.rdp`,
    content: buildRdpFile(computer.id, username),
  };
}
