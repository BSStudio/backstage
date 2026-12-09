import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockAuthApi } from "../helpers";

const mockGetSession = vi.fn();
const mockCreate = vi.fn();
const mockIssue = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockRevalidatePath = vi.fn();

beforeEach(() => {
  vi.resetModules();
  mockGetSession.mockReset();
  mockCreate.mockReset();
  mockIssue.mockReset();
  mockUpdate.mockReset();
  mockDelete.mockReset();
  mockRevalidatePath.mockReset();

  mockAuthApi(mockGetSession);
  vi.doMock("@/lib/prisma", () => ({ default: {} }));
  vi.doMock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
  vi.doMock("@/lib/services/computers", () => ({
    createComputer: mockCreate,
    issueInstallCode: mockIssue,
    updateComputer: mockUpdate,
    deleteComputer: mockDelete,
  }));
  vi.stubEnv("APP_URL", "https://backstage.test");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function session(role: string) {
  return { user: { id: "actor-id", role } };
}

const FORBIDDEN = { success: false, error: "Hozzáférés megtagadva" };

async function importAction() {
  return import("@/lib/actions/computers");
}

describe("createComputerAction", () => {
  const INPUT = { id: "nle4", name: "NLE4", kind: "EDITING" };

  it("adds for a leader and returns the command that installs the agent", async () => {
    mockGetSession.mockResolvedValue(session("LEADER"));
    mockCreate.mockResolvedValue({ id: "nle4", name: "NLE4", code: "c0de" });

    const { createComputerAction } = await importAction();

    expect(await createComputerAction(INPUT)).toEqual({
      success: true,
      data: { name: "NLE4", command: expect.stringContaining("-Code 'c0de'") },
    });
    expect(mockCreate).toHaveBeenCalledWith({}, INPUT, {
      id: "actor-id",
      role: "LEADER",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/computers");
  });

  it("refuses a member", async () => {
    mockGetSession.mockResolvedValue(session("MEMBER"));

    const { createComputerAction } = await importAction();

    expect(await createComputerAction(INPUT)).toEqual(FORBIDDEN);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it.each([
    [undefined, "Érvénytelen számítógépadatok"],
    ["Ez az azonosító már foglalt", "Ez az azonosító már foglalt"],
  ])("names what was wrong with the input (%s)", async (userMessage, error) => {
    const { ValidationError } = await import("@/lib/errors");
    mockGetSession.mockResolvedValue(session("LEADER"));
    mockCreate.mockRejectedValue(new ValidationError({}, userMessage));

    const { createComputerAction } = await importAction();

    expect(await createComputerAction(INPUT)).toEqual({
      success: false,
      error,
    });
  });
});

describe("issueInstallCodeAction", () => {
  it("returns a new command to a leader", async () => {
    mockGetSession.mockResolvedValue(session("LEADER"));
    mockIssue.mockResolvedValue({ id: "nle4", name: "NLE4", code: "c0de" });

    const { issueInstallCodeAction } = await importAction();

    expect(await issueInstallCodeAction("nle4")).toEqual({
      success: true,
      data: { name: "NLE4", command: expect.stringContaining("-Code 'c0de'") },
    });
    expect(mockIssue).toHaveBeenCalledWith({}, "nle4", {
      id: "actor-id",
      role: "LEADER",
    });
  });

  it("refuses a member", async () => {
    mockGetSession.mockResolvedValue(session("MEMBER"));

    const { issueInstallCodeAction } = await importAction();

    expect(await issueInstallCodeAction("nle4")).toEqual(FORBIDDEN);
    expect(mockIssue).not.toHaveBeenCalled();
  });

  it("maps a missing machine to a result rather than throwing", async () => {
    const { NotFoundError } = await import("@/lib/errors");
    mockGetSession.mockResolvedValue(session("LEADER"));
    mockIssue.mockRejectedValue(new NotFoundError());

    const { issueInstallCodeAction } = await importAction();

    expect(await issueInstallCodeAction("nope")).toEqual({
      success: false,
      error: "Nem található",
    });
  });
});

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
