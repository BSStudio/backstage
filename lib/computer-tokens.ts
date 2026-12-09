import { createHash, randomBytes } from "node:crypto";

const SECRET_BYTES = 32;

/** An install code or an agent's token. */
export function mintComputerSecret(): string {
  return randomBytes(SECRET_BYTES).toString("base64url");
}

export function hashComputerSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}
