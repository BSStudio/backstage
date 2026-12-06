import { NextResponse } from "next/server";
import { type Mock, vi } from "vitest";
import type { SyncResult } from "@/lib/sync/executor";
import type { UserRole } from "@/types";

export function mockSession(
  overrides: { id?: string; role?: UserRole; authentikUsername?: string } = {},
) {
  const { id = "test-user-id", role = "MEMBER", authentikUsername } = overrides;

  const session = {
    user: { id, role, authentikUsername },
  };

  vi.doMock("@/lib/session", () => ({
    requireAuth: vi.fn().mockResolvedValue(session),
    requirePermission: vi.fn((allows: (r: UserRole) => boolean) => {
      if (!allows(role)) {
        return Promise.resolve(
          NextResponse.json({ error: "Forbidden" }, { status: 403 }),
        );
      }
      return Promise.resolve(session);
    }),
  }));

  return session;
}

const ok: SyncResult = { success: true, result: null };

export function mockWebsiteOrchestrators() {
  const orchestrateSyncWebsiteMember = vi.fn(
    async (): Promise<SyncResult> => ok,
  );

  vi.doMock(
    "@/lib/sync/website/orchestrators",
    (): typeof import("@/lib/sync/website/orchestrators") => ({
      orchestrateSyncWebsiteMember,
    }),
  );

  return { orchestrateSyncWebsiteMember };
}

export function mockGoogleGroupOrchestrators() {
  const orchestrateAddToAlumniGroup = vi.fn(
    async (): Promise<SyncResult> => ok,
  );
  const orchestrateAddToGoogleGroup = vi.fn(
    async (): Promise<SyncResult> => ok,
  );
  const orchestrateRemoveFromAlumniGroup = vi.fn(
    async (): Promise<SyncResult> => ok,
  );
  const orchestrateRemoveFromGoogleGroup = vi.fn(
    async (): Promise<SyncResult> => ok,
  );

  vi.doMock(
    "@/lib/sync/google/orchestrators",
    (): typeof import("@/lib/sync/google/orchestrators") => ({
      orchestrateAddToAlumniGroup,
      orchestrateAddToGoogleGroup,
      orchestrateRemoveFromAlumniGroup,
      orchestrateRemoveFromGoogleGroup,
    }),
  );

  return {
    orchestrateAddToAlumniGroup,
    orchestrateAddToGoogleGroup,
    orchestrateRemoveFromAlumniGroup,
    orchestrateRemoveFromGoogleGroup,
  };
}

export function stubActiveDirectoryEnv(overrides: Record<string, string> = {}) {
  const env: Record<string, string> = {
    AD_LDAP_URL: "ldaps://dc.studio.test:636",
    AD_BIND_DN: "CN=svc-backstage,OU=Service,DC=studio,DC=test",
    AD_BIND_PASSWORD: "bind-secret",
    AD_USERS_OU: "OU=Members,DC=studio,DC=test",
    AD_UPN_SUFFIX: "studio.test",
    ...overrides,
  };
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
}

// Mocks what `@/lib/session` reads rather than the module itself, so the real session
// helpers — and the actor derivation the actions rely on — stay under test.
export function mockAuthApi(getSession: Mock) {
  vi.doMock("next/headers", () => ({
    headers: vi.fn().mockResolvedValue(new Headers()),
  }));
  vi.doMock("@/lib/auth", () => ({ auth: { api: { getSession } } }));
}

export function mockNoSession() {
  const response = NextResponse.json(
    { error: "Unauthorized" },
    { status: 401 },
  );

  vi.doMock("@/lib/session", () => ({
    requireAuth: vi.fn().mockResolvedValue(response),
    requirePermission: vi.fn().mockResolvedValue(response),
  }));
}
