import { z } from "zod";
import { COMPUTER_KINDS } from "@/types";

// Becomes a host name in the .rdp file.
export const ComputerIdSchema = z
  .string({ error: "Az azonosító megadása kötelező" })
  .trim()
  .toLowerCase()
  .min(2, "Legalább 2 karakter")
  .max(32, "Legfeljebb 32 karakter")
  .regex(
    /^[a-z0-9][a-z0-9-]*$/,
    "Csak kisbetű, szám és kötőjel, kötőjellel nem kezdődhet",
  );

// Unknown keys are stripped, so a newer agent cannot quietly widen what the portal renders.
export const ComputerMetadataSchema = z.object({
  os: z.string().trim().max(120).optional(),
  cpuPercent: z.number().min(0).max(100).optional(),
  memoryPercent: z.number().min(0).max(100).optional(),
  diskPercent: z.number().min(0).max(100).optional(),
  ipAddresses: z.array(z.ipv4()).max(20).optional(),
  // Null when nobody is signed in; absent when the agent does not report it at all.
  loggedInUser: z.string().trim().max(120).nullable().optional(),
  // The lock or sign-in screen is up. Reported rather than resolved into "free" here, so
  // changing what counts as free does not mean reinstalling every agent.
  locked: z.boolean().optional(),
  // A branch ref, not just a tag: bootstrap.ps1 passes -Ref through verbatim.
  agentVersion: z.string().trim().max(120).optional(),
});

export const PingComputerSchema = z.object({
  metadata: ComputerMetadataSchema.default({}),
});

export const ComputerFormSchema = z.object({
  name: z
    .string({ error: "A név megadása kötelező" })
    .trim()
    .min(1, "A név megadása kötelező")
    .max(40, "Legfeljebb 40 karakter"),
  kind: z.enum(COMPUTER_KINDS, { error: "Válassz típust" }),
});

export const CreateComputerSchema = ComputerFormSchema.extend({
  id: ComputerIdSchema,
});

export const UpdateComputerSchema = ComputerFormSchema.partial();

export const RedeemInstallCodeSchema = z.object({
  code: z.string().trim().min(1),
});

export type ComputerMetadata = z.infer<typeof ComputerMetadataSchema>;
export type PingComputerInput = z.infer<typeof PingComputerSchema>;
