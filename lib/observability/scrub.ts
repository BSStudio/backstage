import type {
  Breadcrumb,
  BrowserOptions,
  ErrorEvent,
  Log,
} from "@sentry/nextjs";

type StreamedSpan = Parameters<
  NonNullable<BrowserOptions["beforeSendSpan"]>
>[0];

// Emails and mobiles leak into error *strings*, not just into fields we control:
// an upstream error body can echo the submitted values back. Tags are not
// scrubbed — those values are all ours, and PHONE_PATTERN would eat member ids.

export const REDACTED = "[redacted]";

/** The last part starts with a letter, so releases like app@1.2.3 survive. */
const EMAIL_PATTERN = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-zA-Z][\w-]+/g;

/** International (`+36…`, `0036…`) and Hungarian trunk (`06…`) numbers. */
const PHONE_PATTERN =
  /(?:\+|00)\d[\d\s\-./()]{6,}\d|\b06[\s\-./]?\d{1,2}[\s\-./]?\d{3}[\s\-./]?\d{3,4}\b/g;

const IPV4_PATTERN = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;

/** Requires `::` or eight groups, so clock times like 12:30:05 survive. */
const IPV6_PATTERN =
  /(?<![\w:])(?:(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){0,6}[0-9a-f]{0,4}::(?:[0-9a-f]{1,4}:){0,6}[0-9a-f]{0,4})(?![\w:])/gi;

const SENSITIVE_KEYS = new Set([
  "authorization",
  "cookie",
  "email",
  "mail",
  "mobile",
  "pass",
  "password",
  "payload",
  "phone",
  "pwd",
  "secret",
  "set-cookie",
  "tel",
  "token",
]);

/** Deeper than this is dropped rather than walked. */
const MAX_DEPTH = 6;

export function redactString(value: string): string {
  return value
    .replace(EMAIL_PATTERN, REDACTED)
    .replace(PHONE_PATTERN, REDACTED)
    .replace(IPV4_PATTERN, REDACTED)
    .replace(IPV6_PATTERN, REDACTED);
}

export function redactPii(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return redactString(value);
  if (value === null || typeof value !== "object") return value;
  if (depth >= MAX_DEPTH) return REDACTED;

  if (Array.isArray(value)) {
    return value.map((item) => redactPii(item, depth + 1));
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      SENSITIVE_KEYS.has(key.toLowerCase())
        ? REDACTED
        : redactPii(item, depth + 1),
    ]),
  );
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  if (breadcrumb.message) breadcrumb.message = redactString(breadcrumb.message);
  if (breadcrumb.data) {
    breadcrumb.data = redactPii(breadcrumb.data) as Record<string, unknown>;
  }
  return breadcrumb;
}

/** Outgoing calls name their URL, query string included. */
export function scrubSpan(span: StreamedSpan): StreamedSpan {
  return {
    ...span,
    name: redactString(span.name),
    attributes: redactPii(span.attributes) as StreamedSpan["attributes"],
  };
}

export function scrubLog(log: Log): Log {
  return {
    ...log,
    message: redactString(String(log.message)),
    attributes: redactPii(log.attributes) as Log["attributes"],
  };
}

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  if (event.message) event.message = redactString(event.message);

  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = redactString(exception.value);
  }

  if (event.extra) {
    event.extra = redactPii(event.extra) as Record<string, unknown>;
  }
  if (event.contexts) {
    event.contexts = redactPii(event.contexts) as ErrorEvent["contexts"];
  }
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb);
  }

  if (event.user) {
    event.user = { id: event.user.id, username: event.user.username };
  }

  // Drops headers, cookies and body along with everything else unlisted.
  if (event.request) {
    event.request = {
      method: event.request.method,
      url: event.request.url && redactString(event.request.url),
      query_string: redactPii(event.request.query_string) as never,
    };
  }

  return event;
}
