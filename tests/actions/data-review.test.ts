import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockAuthApi } from "../helpers";

const mockGetSession = vi.fn();
const mockStartDataReview = vi.fn();
const mockRevalidatePath = vi.fn();

beforeEach(() => {
  vi.resetModules();
  mockGetSession.mockReset();
  mockStartDataReview.mockReset();
  mockRevalidatePath.mockReset();

  mockAuthApi(mockGetSession);
  vi.doMock("@/lib/prisma", () => ({ default: {} }));
  vi.doMock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
  vi.doMock("@/lib/services/data-review", () => ({
    startDataReview: mockStartDataReview,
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
