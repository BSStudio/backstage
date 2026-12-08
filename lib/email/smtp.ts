import { createTransport } from "nodemailer";
import addressparser from "nodemailer/lib/addressparser";
import { EXTERNAL_REQUEST_TIMEOUT_MS } from "@/lib/http";

// 465 wraps the session in TLS from the first byte; everything else negotiates STARTTLS.
const IMPLICIT_TLS_PORT = 465;
const DEFAULT_PORT = 587;

export class EmailError extends Error {
  constructor(message: string) {
    super(`Email error: ${message}`);
    this.name = "EmailError";
  }
}

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  bcc?: string;
}

export interface EmailSendResult {
  messageId: string;
  /** The relay's own reply, e.g. `250 2.0.0 OK`. */
  response: string | null;
}

/** The studio's public point of contact, every letter's Reply-To. */
export function contactAddress(): string | undefined {
  return process.env.SMTP_CONTACT || undefined;
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
}

function getConfig() {
  const host = process.env.SMTP_HOST;
  const from = process.env.SMTP_FROM;
  if (!host || !from) {
    throw new Error("Missing SMTP_HOST or SMTP_FROM environment variables");
  }

  const port = Number(process.env.SMTP_PORT) || DEFAULT_PORT;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;

  return {
    host,
    port,
    from,
    // A relay that accepts mail from this host by address needs no credentials, and an
    // empty `auth` would make nodemailer offer AUTH with an empty username.
    auth: user && pass ? { user, pass } : undefined,
    contact: contactAddress(),
  };
}

function addressOf(entry: string | { address: string }): string {
  return (typeof entry === "string" ? entry : entry.address).toLowerCase();
}

// A host with several addresses that all refuse fails as an AggregateError with no message.
function sendFailure(error: unknown): string {
  const errors: Error[] =
    error instanceof AggregateError ? error.errors : [error as Error];
  return errors.map(({ message }) => message).join(", ");
}

export async function sendEmail(
  email: OutgoingEmail,
): Promise<EmailSendResult> {
  const { host, port, from, auth, contact } = getConfig();

  const transport = createTransport({
    host,
    port,
    secure: port === IMPLICIT_TLS_PORT,
    auth,
    connectionTimeout: EXTERNAL_REQUEST_TIMEOUT_MS,
    greetingTimeout: EXTERNAL_REQUEST_TIMEOUT_MS,
    socketTimeout: EXTERNAL_REQUEST_TIMEOUT_MS,
  });

  try {
    const info = await transport
      .sendMail({ from, replyTo: contact, ...email })
      .catch((error: unknown) => {
        throw new EmailError(sendFailure(error));
      });

    // A Bcc can be accepted while the member's own address is refused.
    const recipients = new Set(
      addressparser(email.to, { flatten: true }).map(addressOf),
    );
    if (!info.accepted.some((entry) => recipients.has(addressOf(entry)))) {
      throw new EmailError(`The relay refused ${email.to}`);
    }

    return { messageId: info.messageId, response: info.response ?? null };
  } finally {
    transport.close();
  }
}
