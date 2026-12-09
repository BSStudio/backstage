import type { ErrorEvent } from "@sentry/nextjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { REDACTED, scrubLog, scrubSpan } from "@/lib/observability/scrub";
import {
  isExpectedError,
  sentryInitOptions,
  tracesSampler,
} from "@/lib/observability/sentry";

const envKeys = [
  "NEXT_PUBLIC_SENTRY_DSN",
  "NEXT_PUBLIC_SENTRY_ENVIRONMENT",
  "NEXT_PUBLIC_SENTRY_RELEASE",
] as const;

const original = Object.fromEntries(
  envKeys.map((key) => [key, process.env[key]]),
);

afterEach(() => {
  for (const key of envKeys) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

describe("isExpectedError", () => {
  it("recognises the typed service errors by name", () => {
    expect(isExpectedError(new NotFoundError())).toBe(true);
    expect(isExpectedError(new ForbiddenError())).toBe(true);
    expect(isExpectedError(new ValidationError({}))).toBe(true);
  });

  it("treats anything else as an incident", () => {
    expect(isExpectedError(new Error("Authentik 502"))).toBe(false);
    expect(isExpectedError("not an error")).toBe(false);
  });
});

describe("sentryInitOptions", () => {
  it("is disabled without a DSN", () => {
    delete process.env.NEXT_PUBLIC_SENTRY_DSN;
    const options = sentryInitOptions();

    expect(options.dsn).toBeUndefined();
    expect(options.enabled).toBe(false);
  });

  it("tags the release from the build version and collects no PII", () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN = "https://key@sentry.example/1";
    process.env.NEXT_PUBLIC_SENTRY_RELEASE = "backstage@1.2.3.4+abc1234";
    process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT = "production";

    const options = sentryInitOptions();

    expect(options.enabled).toBe(true);
    expect(options.release).toBe("backstage@1.2.3.4+abc1234");
    expect(options.environment).toBe("production");
    expect(options.dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      databaseQueryData: false,
      urlQueryParams: { deny: ["name"] },
    });
    // Not 0 — Sentry reads 0 as "tracing on, sample nothing".
    expect(options).not.toHaveProperty("tracesSampleRate");
  });

  it("sends logs, scrubbed like events", () => {
    const options = sentryInitOptions();

    expect(options.enableLogs).toBe(true);
    expect(options.beforeSendLog).toBe(scrubLog);
  });

  it("traces through the sampler and scrubs the spans it sends", () => {
    const options = sentryInitOptions();

    expect(options.tracesSampler).toBe(tracesSampler);
    expect(options.beforeSendSpan).toBe(scrubSpan);
  });

  it("falls back to NODE_ENV for the environment", () => {
    delete process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT;
    expect(sentryInitOptions().environment).toBe(process.env.NODE_ENV);
  });

  it("drops events for the typed service errors", () => {
    const { beforeSend } = sentryInitOptions();

    for (const type of ["NotFoundError", "ForbiddenError", "ValidationError"]) {
      const event = { exception: { values: [{ type }] } } as ErrorEvent;
      expect(beforeSend(event)).toBeNull();
    }
  });

  it("reads the thrown error, not its cause, when the chain is linked", () => {
    const { beforeSend } = sentryInitOptions();

    const wrapped = {
      exception: {
        values: [{ type: "NotFoundError" }, { type: "Error" }],
      },
    } as ErrorEvent;
    expect(beforeSend(wrapped)).not.toBeNull();

    const expected = {
      exception: {
        values: [{ type: "Error" }, { type: "NotFoundError" }],
      },
    } as ErrorEvent;
    expect(beforeSend(expected)).toBeNull();
  });

  it("scrubs the events it does send", () => {
    const { beforeSend } = sentryInitOptions();
    const event = {
      exception: { values: [{ type: "Error", value: "no such user a@b.co" }] },
    } as ErrorEvent;

    expect(beforeSend(event)).toMatchObject({
      exception: { values: [{ value: `no such user ${REDACTED}` }] },
    });
  });

  it("scrubs an event with no exception type", () => {
    const { beforeSend } = sentryInitOptions();
    expect(beforeSend({ message: "boom" } as ErrorEvent)).toEqual({
      message: "boom",
    });
  });
});

describe("tracesSampler", () => {
  function context(name: string, attributes = {}) {
    return {
      name,
      attributes,
      inheritOrSampleWith: vi.fn((rate: number) => rate),
    } as unknown as Parameters<typeof tracesSampler>[0];
  }

  it.each(["GET /api/health", "POST /api/computers/ping"])(
    "never traces %s",
    (name) => {
      expect(tracesSampler(context(name))).toBe(0);
    },
  );

  it("reads the path from the attributes when the name has none", () => {
    expect(tracesSampler(context("GET", { "url.path": "/api/health" }))).toBe(
      0,
    );
  });

  it.each([
    ["middleware GET", "/api/health"],
    ["middleware POST", "/api/computers/ping"],
    ["GET", "/api/health?probe=1"],
  ])("never traces the %s span of %s", (name, target) => {
    expect(tracesSampler(context(name, { "http.target": target }))).toBe(0);
  });

  it("samples everything else at 0.5, deferring to an incoming decision", () => {
    const members = context("GET /members");

    expect(tracesSampler(members)).toBe(0.5);
    expect(members.inheritOrSampleWith).toHaveBeenCalledWith(0.5);
  });
});
