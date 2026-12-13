import { z } from "zod";
import {
  type Computer,
  type ComputerKind,
  Prisma,
  type PrismaClient,
} from "@/app/generated/prisma/client";
import { displayedAddresses } from "@/lib/computer-addresses";
import { hashComputerSecret, mintComputerSecret } from "@/lib/computer-tokens";
import {
  type ComputerStatus,
  computerStatus,
  formatComputerName,
  INSTALL_CODE_VALID_MINUTES,
} from "@/lib/computers";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { type Actor, ensureCanManageComputers } from "@/lib/permissions";
import { buildRdpFile, isRdpConfigured } from "@/lib/rdp";
import {
  type ComputerMetadata,
  ComputerMetadataSchema,
  CreateComputerSchema,
  PingComputerSchema,
  RedeemInstallCodeSchema,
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
  lastSeenAt: Date | null;
  metadata: ComputerMetadata;
  /** The reported ones worth showing, most important first. */
  ipAddresses: string[];
}

// Re-parsed rather than cast, so a row written by an older agent is still readable.
function readMetadata(computer: Computer): ComputerMetadata {
  return ComputerMetadataSchema.catch({}).parse(computer.metadata);
}

function toView(computer: Computer, now: Date): ComputerView {
  const metadata = readMetadata(computer);
  return {
    id: computer.id,
    name: computer.name,
    kind: computer.kind,
    status: computerStatus(computer.lastSeenAt, now),
    lastSeenAt: computer.lastSeenAt,
    metadata,
    ipAddresses: displayedAddresses(metadata.ipAddresses ?? []),
  };
}

/** Every member may see which workstations are free, so this takes no actor. */
export async function listComputers(
  prisma: PrismaClient,
  { includePending = false, now = new Date() } = {},
): Promise<ComputerView[]> {
  const computers = await prisma.computer.findMany({
    where: includePending ? {} : { lastSeenAt: { not: null } },
    orderBy: { id: "asc" },
  });
  return computers
    .map((computer) => toView(computer, now))
    .sort((a, b) => a.name.localeCompare(b.name, "hu", { numeric: true }));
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

// The digest is all that is stored, so the code exists only in what the caller gets back.
function newInstallCode() {
  const code = mintComputerSecret();
  return {
    code,
    columns: {
      installCodeHash: hashComputerSecret(code),
      installCodeExpiresAt: new Date(
        Date.now() + INSTALL_CODE_VALID_MINUTES * 60_000,
      ),
    },
  };
}

export interface IssuedInstallCode {
  id: string;
  name: string;
  code: string;
}

export async function createComputer(
  prisma: PrismaClient,
  input: unknown,
  actor: Actor,
): Promise<IssuedInstallCode> {
  ensureCanManageComputers(actor);

  const parsed = CreateComputerSchema.safeParse(input);
  if (!parsed.success) throw new ValidationError(z.treeifyError(parsed.error));

  const { id, name } = parsed.data;
  const { code, columns } = newInstallCode();

  try {
    await prisma.$transaction([
      prisma.computer.create({ data: { ...parsed.data, ...columns } }),
      prisma.auditLog.create({
        data: {
          actorId: actor.id,
          targetLabel: name,
          action: "COMPUTER_CREATED",
          diff: { created: parsed.data },
        },
      }),
    ]);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const message = "Ez az azonosító már foglalt";
      throw new ValidationError(
        { errors: [], properties: { id: { errors: [message] } } },
        message,
      );
    }
    throw error;
  }

  return { id, name, code };
}

/** Leaves the running agent's token alone: it is replaced when the new code is redeemed. */
export async function issueInstallCode(
  prisma: PrismaClient,
  id: string,
  actor: Actor,
): Promise<IssuedInstallCode> {
  ensureCanManageComputers(actor);

  const computer = await prisma.computer.findUnique({ where: { id } });
  if (!computer) throw new NotFoundError();

  const { name } = computer;
  const { code, columns } = newInstallCode();

  await prisma.$transaction([
    prisma.computer.update({ where: { id }, data: columns }),
    prisma.auditLog.create({
      data: {
        actorId: actor.id,
        targetLabel: name,
        action: "COMPUTER_INSTALL_CODE_ISSUED",
        diff: {
          installCodeExpiresAt: {
            old: computer.installCodeExpiresAt?.toISOString() ?? null,
            new: columns.installCodeExpiresAt.toISOString(),
          },
        },
      },
    }),
  ]);

  return { id, name, code };
}

export interface EnrolledComputer {
  computerId: string;
  token: string;
}

/** Null for a code that is unknown, used or expired. */
export async function redeemInstallCode(
  prisma: PrismaClient,
  input: unknown,
): Promise<EnrolledComputer | null> {
  const parsed = RedeemInstallCodeSchema.safeParse(input);
  if (!parsed.success) throw new ValidationError(z.treeifyError(parsed.error));

  const token = mintComputerSecret();

  // A single statement, so of two simultaneous calls only one finds the code.
  const [computer] = await prisma.computer.updateManyAndReturn({
    where: {
      installCodeHash: hashComputerSecret(parsed.data.code),
      installCodeExpiresAt: { gt: new Date() },
    },
    data: {
      tokenHash: hashComputerSecret(token),
      installCodeHash: null,
      installCodeExpiresAt: null,
    },
    select: { id: true },
  });

  return computer ? { computerId: computer.id, token } : null;
}

export async function authenticateComputer(
  prisma: PrismaClient,
  token: string,
): Promise<Computer | null> {
  return prisma.computer.findUnique({
    where: { tokenHash: hashComputerSecret(token) },
  });
}

/** Null when the machine was deleted or reinstalled since it authenticated. */
export async function recordComputerPing(
  prisma: PrismaClient,
  { id, tokenHash, kind }: Computer,
  input: unknown,
): Promise<Computer | null> {
  const parsed = PingComputerSchema.safeParse(input);
  if (!parsed.success) throw new ValidationError(z.treeifyError(parsed.error));

  const { metadata } = parsed.data;

  const [computer] = await prisma.computer.updateManyAndReturn({
    where: { id, tokenHash },
    data: {
      metadata: kind === "OTHER" ? withoutOccupancy(metadata) : metadata,
      lastSeenAt: new Date(),
    },
  });

  return computer ?? null;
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
        ...parsed.data,
        ...(diff.kind?.new === "OTHER" && {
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
