import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockAuthApi } from "../helpers";

const mockGetSession = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockRevalidatePath = vi.fn();

beforeEach(() => {
  vi.resetModules();
  mockGetSession.mockReset();
  mockUpdate.mockReset();
  mockDelete.mockReset();
  mockRevalidatePath.mockReset();

  mockAuthApi(mockGetSession);
  vi.doMock("@/lib/prisma", () => ({ default: {} }));
  vi.doMock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
  vi.doMock("@/lib/services/computers", () => ({
    updateComputer: mockUpdate,
    deleteComputer: mockDelete,
  }));
});

function session(role: string) {
  return { user: { id: "actor-id", role } };
}

const FORBIDDEN = { success: false, error: "Hozzáférés megtagadva" };

async function importAction() {
  return import("@/lib/actions/computers");
}

describe("updateComputerAction", () => {
  it("updates for a leader and revalidates both pages showing the machine", async () => {
    mockGetSession.mockResolvedValue(session("LEADER"));
    mockUpdate.mockResolvedValue({ id: "nle4", name: "Négyes" });

    const { updateComputerAction } = await importAction();

    expect(await updateComputerAction("nle4", { name: "Négyes" })).toEqual({
      success: true,
      data: { name: "Négyes" },
    });
    expect(mockUpdate).toHaveBeenCalledWith(
      {},
      "nle4",
      { name: "Négyes" },
      { id: "actor-id", role: "LEADER" },
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/computers");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/");
  });

  it("refuses a member", async () => {
    mockGetSession.mockResolvedValue(session("MEMBER"));

    const { updateComputerAction } = await importAction();

    expect(await updateComputerAction("nle4", {})).toEqual(FORBIDDEN);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("names what was wrong with the input", async () => {
    const { ValidationError } = await import("@/lib/errors");
    mockGetSession.mockResolvedValue(session("LEADER"));
    mockUpdate.mockRejectedValue(new ValidationError({}));

    const { updateComputerAction } = await importAction();

    expect(await updateComputerAction("nle4", { name: "" })).toEqual({
      success: false,
      error: "Érvénytelen számítógépadatok",
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("deleteComputerAction", () => {
  it("deletes for a leader and revalidates both pages showing the machine", async () => {
    mockGetSession.mockResolvedValue(session("LEADER"));
    mockDelete.mockResolvedValue({ deleted: true });

    const { deleteComputerAction } = await importAction();

    expect(await deleteComputerAction("nle4")).toEqual({
      success: true,
      data: null,
    });
    expect(mockDelete).toHaveBeenCalledWith({}, "nle4", {
      id: "actor-id",
      role: "LEADER",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/computers");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/");
  });

  it("refuses a member", async () => {
    mockGetSession.mockResolvedValue(session("MEMBER"));

    const { deleteComputerAction } = await importAction();

    expect(await deleteComputerAction("nle4")).toEqual(FORBIDDEN);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("refuses an unauthenticated caller", async () => {
    mockGetSession.mockResolvedValue(null);

    const { deleteComputerAction } = await importAction();

    expect(await deleteComputerAction("nle4")).toEqual(FORBIDDEN);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("maps a missing machine to a result rather than throwing", async () => {
    // Imported after resetModules, or the action's instanceof check sees another instance.
    const { NotFoundError } = await import("@/lib/errors");
    mockGetSession.mockResolvedValue(session("ADMIN"));
    mockDelete.mockRejectedValue(new NotFoundError());

    const { deleteComputerAction } = await importAction();

    expect(await deleteComputerAction("nope")).toEqual({
      success: false,
      error: "Nem található",
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
