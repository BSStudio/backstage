import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { mapServiceError } from "@/lib/errors";
import { logger } from "@/lib/observability/logger";
import prisma from "@/lib/prisma";
import { redeemInstallCode } from "@/lib/services/computers";

// No rate limit: a code is 256 random bits.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);

  try {
    const enrolled = await redeemInstallCode(prisma, body);
    if (!enrolled) {
      return NextResponse.json(
        { error: "Invalid or expired install code" },
        { status: 401 },
      );
    }
    logger.info("computers.enroll", { computerId: enrolled.computerId });
    return NextResponse.json(enrolled);
  } catch (error) {
    return mapServiceError(error);
  }
}
