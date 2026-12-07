import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockAuthApi } from "../helpers";

const mockGetSession = vi.fn();
const mockRequestEmailChange = vi.fn();
const mockCancelEmailChange = vi.fn();
const mockConfirmEmailChange = vi.fn();
const mockRevalidatePath = vi.fn();

const ACTOR = expect.objectContaining({ id: "actor-id", role: "MEMBER" });
const NO_SESSION = { success: false, error: "Jogosulatlan hozzáférés" };

beforeEach(() => {
  vi.resetModules();
  mockGetSession.mockReset();
  mockRequestEmailChange.mockReset();
  mockCancelEmailChange.mockReset();
  mockConfirmEmailChange.mockReset();
  mockRevalidatePath.mockReset();

  mockAuthApi(mockGetSession);
  vi.doMock("@/lib/prisma", () => ({ default: {} }));
  vi.doMock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
  vi.doMock("@/lib/services/email-change", () => ({
    requestEmailChange: mockRequestEmailChange,
    cancelEmailChange: mockCancelEmailChange,
    confirmEmailChange: mockConfirmEmailChange,
  }));

  mockGetSession.mockResolvedValue({
    user: { id: "actor-id", role: "MEMBER" },
  });
});

async function importActions() {
  return import("@/lib/actions/email-change");
}

function revalidatedPaths() {
  return mockRevalidatePath.mock.calls.map(([path]) => path);
}

describe("requestEmailChangeAction", () => {
  it("rejects a request with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const { requestEmailChangeAction } = await importActions();

    expect(await requestEmailChangeAction({ email: "a@example.hu" })).toEqual(
      NO_SESSION,
    );
    expect(mockRequestEmailChange).not.toHaveBeenCalled();
  });

  it("requests for the caller and refreshes their page", async () => {
    const pending = { email: "a@example.hu", expiresAt: new Date() };
    mockRequestEmailChange.mockResolvedValue(pending);
    const { requestEmailChangeAction } = await importActions();

    expect(await requestEmailChangeAction({ email: "a@example.hu" })).toEqual({
      success: true,
      data: pending,
    });
    expect(mockRequestEmailChange).toHaveBeenCalledWith({}, ACTOR, {
      email: "a@example.hu",
    });
    expect(revalidatedPaths()).toEqual(["/members/actor-id"]);
  });

  it("passes on the reason of a refusal", async () => {
    const { ValidationError } = await import("@/lib/errors");
    mockRequestEmailChange.mockRejectedValue(
      new ValidationError({}, "Ez a jelenlegi email címed"),
    );
    const { requestEmailChangeAction } = await importActions();

    expect(await requestEmailChangeAction({ email: "a@example.hu" })).toEqual({
      success: false,
      error: "Ez a jelenlegi email címed",
    });
  });

  it("names the field when the address is malformed", async () => {
    const { ValidationError } = await import("@/lib/errors");
    mockRequestEmailChange.mockRejectedValue(new ValidationError({}));
    const { requestEmailChangeAction } = await importActions();

    expect(await requestEmailChangeAction({ email: "a" })).toEqual({
      success: false,
      error: "Érvénytelen email cím",
    });
  });
});

describe("cancelEmailChangeAction", () => {
  it("rejects a request with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const { cancelEmailChangeAction } = await importActions();

    expect(await cancelEmailChangeAction()).toEqual(NO_SESSION);
    expect(mockCancelEmailChange).not.toHaveBeenCalled();
  });

  it("cancels the caller's request and refreshes their page", async () => {
    const { cancelEmailChangeAction } = await importActions();

    expect(await cancelEmailChangeAction()).toEqual({
      success: true,
      data: null,
    });
    expect(mockCancelEmailChange).toHaveBeenCalledWith({}, ACTOR);
    expect(revalidatedPaths()).toEqual(["/members/actor-id"]);
  });
});

describe("confirmEmailChangeAction", () => {
  const OPTIONS = { addNewToGroup: true, removeOldFromGroup: false };

  it("rejects a request with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const { confirmEmailChangeAction } = await importActions();

    expect(await confirmEmailChangeAction("token", OPTIONS)).toEqual(
      NO_SESSION,
    );
    expect(mockConfirmEmailChange).not.toHaveBeenCalled();
  });

  it("confirms as the caller and refreshes their page and the member lists", async () => {
    mockConfirmEmailChange.mockResolvedValue({
      member: { id: "actor-id", email: "a@example.hu" },
      syncErrors: ["Permission denied"],
    });
    const { confirmEmailChangeAction } = await importActions();

    expect(await confirmEmailChangeAction("token", OPTIONS)).toEqual({
      success: true,
      data: { memberId: "actor-id" },
      syncErrors: ["Permission denied"],
    });
    expect(mockConfirmEmailChange).toHaveBeenCalledWith(
      {},
      ACTOR,
      "token",
      OPTIONS,
    );
    expect(revalidatedPaths()).toEqual([
      "/members",
      "/members/alumni",
      "/members/archived",
      "/members/leadership",
      "/members/actor-id",
    ]);
  });

  it("passes on the reason of a refusal", async () => {
    const { ValidationError } = await import("@/lib/errors");
    mockConfirmEmailChange.mockRejectedValue(
      new ValidationError({}, "A megerősítő link érvénytelen vagy lejárt"),
    );
    const { confirmEmailChangeAction } = await importActions();

    expect(await confirmEmailChangeAction("token", OPTIONS)).toEqual({
      success: false,
      error: "A megerősítő link érvénytelen vagy lejárt",
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
