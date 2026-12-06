import { createHash, randomBytes } from "node:crypto";

export const EMAIL_CHANGE_VALID_MINUTES = 60;

const TOKEN_BYTES = 32;

// base64url: the token is a URL path segment.
export function mintEmailChangeToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

export function hashEmailChangeToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function emailChangeConfirmPath(token: string): string {
  return `/email-change/${token}`;
}
