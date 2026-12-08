import { NextResponse } from "next/server";

export function bearerToken(req: Request): string | null {
  const header = req.headers.get("authorization");
  return header?.match(/^Bearer (.+)$/i)?.[1] ?? null;
}

export function unauthorized(): NextResponse {
  return NextResponse.json(
    { error: "Unauthorized" },
    { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
  );
}
