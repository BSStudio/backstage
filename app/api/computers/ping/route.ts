import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { bearerToken, unauthorized } from "@/lib/bearer";
import { mapServiceError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/observability/logger";
import prisma from "@/lib/prisma";
import { createRateLimiter } from "@/lib/rate-limit";
import {
  authenticateComputer,
  recordComputerPing,
} from "@/lib/services/computers";

// An agent pings once a minute. Anything near this ceiling is a schedule misconfigured
// into a loop, not a machine reporting faster than we asked.
const rateLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 });

export async function POST(req: NextRequest) {
  const token = bearerToken(req);
  const computer = token && (await authenticateComputer(prisma, token));
  if (!computer) return unauthorized();

  const { allowed, retryAfterSeconds } = rateLimiter.consume(computer.id);
  if (!allowed) {
    logger.warn("computers.ping", {
      computerId: computer.id,
      outcome: "rate_limited",
    });
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
    );
  }

  // A mangled body becomes a 400 from the schema rather than a Sentry incident of ours.
  const body = await req.json().catch(() => null);

  try {
    const updated = await recordComputerPing(prisma, computer, body);
    if (!updated) return unauthorized();
    return NextResponse.json({
      id: updated.id,
      lastSeenAt: updated.lastSeenAt,
    });
  } catch (error) {
    logger.warn("computers.ping", {
      computerId: computer.id,
      outcome: "error",
      message: (error as Error).message,
      // "Validation failed" alone names no field, and nobody reads an agent's 400 body.
      details: error instanceof ValidationError ? error.details : undefined,
    });
    return mapServiceError(error);
  }
}
