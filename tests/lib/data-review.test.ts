import { describe, expect, it } from "vitest";
import {
  type DataReviewSubject,
  isDataReviewEligible,
  isDataReviewPending,
} from "@/lib/data-review";
import { localMemberId } from "@/types";

const ROUND = new Date("2026-12-01T10:00:00Z");
const BEFORE = new Date("2026-11-01T10:00:00Z");
const AFTER = new Date("2026-12-02T10:00:00Z");

function subject(
  overrides: Partial<DataReviewSubject> = {},
): DataReviewSubject {
  return {
    id: "8f0c2b3e-1111-4c4c-9c9c-000000000001",
    status: "MEMBER",
    archived: false,
    createdAt: BEFORE,
    dataValidatedAt: null,
    ...overrides,
  };
}

describe("isDataReviewEligible", () => {
  it("accepts an active member with an Authentik account", () => {
    expect(isDataReviewEligible(subject())).toBe(true);
  });

  it("accepts every non-alumni status", () => {
    for (const status of [
      "MEMBER_CANDIDATE_CANDIDATE",
      "MEMBER_CANDIDATE",
    ] as const) {
      expect(isDataReviewEligible(subject({ status }))).toBe(true);
    }
  });

  it("refuses an archived member", () => {
    expect(isDataReviewEligible(subject({ archived: true }))).toBe(false);
  });

  it("refuses both alumni statuses", () => {
    expect(isDataReviewEligible(subject({ status: "ACTIVE_ALUMNI" }))).toBe(
      false,
    );
    expect(isDataReviewEligible(subject({ status: "ALUMNI" }))).toBe(false);
  });

  it("refuses a member with no Authentik account", () => {
    expect(isDataReviewEligible(subject({ id: localMemberId() }))).toBe(false);
  });
});

describe("isDataReviewPending", () => {
  it("is never pending before the first round", () => {
    expect(isDataReviewPending(subject(), null)).toBe(false);
  });

  it("is pending for a member who never confirmed", () => {
    expect(isDataReviewPending(subject(), ROUND)).toBe(true);
  });

  it("is pending when the last confirmation predates the round", () => {
    expect(
      isDataReviewPending(subject({ dataValidatedAt: BEFORE }), ROUND),
    ).toBe(true);
  });

  it("is settled by a confirmation after the round started", () => {
    expect(
      isDataReviewPending(subject({ dataValidatedAt: AFTER }), ROUND),
    ).toBe(false);
  });

  it("skips a member who joined after the round started", () => {
    expect(isDataReviewPending(subject({ createdAt: AFTER }), ROUND)).toBe(
      false,
    );
  });

  it("skips an ineligible member", () => {
    expect(isDataReviewPending(subject({ status: "ALUMNI" }), ROUND)).toBe(
      false,
    );
  });
});
