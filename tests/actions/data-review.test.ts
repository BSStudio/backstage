import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockAuthApi } from "../helpers";

const mockGetSession = vi.fn();
const mockStartDataReview = vi.fn();
const mockConfirmOwnData = vi.fn();
const mockRevalidatePath = vi.fn();
const mockSetCookie = vi.fn();

beforeEach(() => {
  vi.resetModules();
  mockGetSession.mockReset();
  mockStartDataReview.mockReset();
  mockConfirmOwnData.mockReset();
  mockRevalidatePath.mockReset();
  mockSetCookie.mockReset();

  mockAuthApi(mockGetSession);
  vi.doMock("next/headers", () => ({
    headers: vi.fn().mockResolvedValue(new Headers()),
    cookies: vi.fn().mockResolvedValue({ set: mockSetCookie }),
  }));
  vi.doMock("@/lib/prisma", () => ({ default: {} }));
  vi.doMock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
  vi.doMock("@/lib/services/data-review", () => ({
    startDataReview: mockStartDataReview,
    confirmOwnData: mockConfirmOwnData,
  }));
});

function session(role: string) {
  return { user: { id: "actor-id", role } };
}

async function importActions() {
  return import("@/lib/actions/data-review");
}

describe("startDataReviewAction", () => {
  it("rejects a request with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const { startDataReviewAction } = await importActions();

    expect(await startDataReviewAction()).toEqual({
      success: false,
      error: "Hozzáférés megtagadva",
    });
    expect(mockStartDataReview).not.toHaveBeenCalled();
  });

  it("rejects a leader before the service is reached", async () => {
    mockGetSession.mockResolvedValue(session("LEADER"));
    const { startDataReviewAction } = await importActions();

    expect(await startDataReviewAction()).toEqual({
      success: false,
      error: "Hozzáférés megtagadva",
    });
    expect(mockStartDataReview).not.toHaveBeenCalled();
  });

  it("reports how many letters went out, with the failures as syncErrors", async () => {
    mockGetSession.mockResolvedValue(session("ADMIN"));
    mockStartDataReview.mockResolvedValue({
      startedAt: new Date(),
      recipients: 30,
      sent: 29,
      syncErrors: ["Email error: The relay refused x@example.hu"],
    });
    const { startDataReviewAction } = await importActions();

    expect(await startDataReviewAction()).toEqual({
      success: true,
      data: { recipients: 30, sent: 29 },
      syncErrors: ["Email error: The relay refused x@example.hu"],
    });
    expect(mockStartDataReview).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ id: "actor-id", role: "ADMIN" }),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/data-review");
  });

  it("maps a service refusal to the forbidden result", async () => {
    const { ForbiddenError } = await import("@/lib/errors");
    mockGetSession.mockResolvedValue(session("ADMIN"));
    mockStartDataReview.mockRejectedValue(new ForbiddenError());
    const { startDataReviewAction } = await importActions();

    expect(await startDataReviewAction()).toEqual({
      success: false,
      error: "Hozzáférés megtagadva",
    });
  });
});

describe("confirmOwnDataAction", () => {
  it("rejects a request with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const { confirmOwnDataAction } = await importActions();

    expect(await confirmOwnDataAction()).toEqual({
      success: false,
      error: "Jogosulatlan hozzáférés",
    });
    expect(mockConfirmOwnData).not.toHaveBeenCalled();
  });

  it("confirms for the caller, whatever their role", async () => {
    mockGetSession.mockResolvedValue(session("MEMBER"));
    mockConfirmOwnData.mockResolvedValue({ dataValidatedAt: new Date() });
    const { confirmOwnDataAction } = await importActions();

    expect(await confirmOwnDataAction()).toEqual({
      success: true,
      data: null,
    });
    expect(mockConfirmOwnData).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ id: "actor-id", role: "MEMBER" }),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/data-review");
  });

  it("maps a login with no member row to not found", async () => {
    const { NotFoundError } = await import("@/lib/errors");
    mockGetSession.mockResolvedValue(session("MEMBER"));
    mockConfirmOwnData.mockRejectedValue(new NotFoundError());
    const { confirmOwnDataAction } = await importActions();

    expect(await confirmOwnDataAction()).toEqual({
      success: false,
      error: "Nem található",
    });
  });
});

describe("dismissDataReviewAction", () => {
  it("rejects a request with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const { dismissDataReviewAction } = await importActions();

    expect(await dismissDataReviewAction("round-1")).toEqual({
      success: false,
      error: "Jogosulatlan hozzáférés",
    });
    expect(mockSetCookie).not.toHaveBeenCalled();
  });

  it("remembers the round and the login session in a cookie the page cannot read", async () => {
    mockGetSession.mockResolvedValue({
      ...session("MEMBER"),
      session: { id: "session-1" },
    });
    const { dismissDataReviewAction } = await importActions();

    expect(await dismissDataReviewAction(" round-1 ")).toEqual({
      success: true,
      data: null,
    });
    expect(mockSetCookie).toHaveBeenCalledWith(
      "data-review-dismissed",
      "round-1:session-1",
      { httpOnly: true, sameSite: "lax" },
    );
  });

  it.each([[""], ["   "], [42], [null]])(
    "refuses a round id that is not a non-empty string (%j)",
    async (roundId) => {
      mockGetSession.mockResolvedValue(session("MEMBER"));
      const { dismissDataReviewAction } = await importActions();

      expect(await dismissDataReviewAction(roundId)).toEqual({
        success: false,
        error: "Érvénytelen adatok",
      });
      expect(mockSetCookie).not.toHaveBeenCalled();
    },
  );
});
