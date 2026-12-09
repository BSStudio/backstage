import { describe, expect, it } from "vitest";
import {
  COMPUTER_ONLINE_WINDOW_MS,
  COMPUTER_REFRESH_MS,
  COMPUTER_TONE_STYLE,
  COMPUTER_TONES,
  computerGauges,
  computerStatus,
  computerVerdict,
  countFreeComputers,
  formatComputerName,
  formatLastSeen,
} from "@/lib/computers";
import type { ComputerMetadata } from "@/lib/services/computer-schemas";

const NOW = new Date("2026-09-03T12:00:00Z");

function ago(ms: number): Date {
  return new Date(NOW.getTime() - ms);
}

function online(metadata: ComputerMetadata) {
  return { status: "ONLINE" as const, metadata };
}

describe("formatComputerName", () => {
  it("is the slug as the studio writes it", () => {
    expect(formatComputerName("nle4")).toBe("NLE4");
    expect(formatComputerName("stream-pc")).toBe("STREAM-PC");
  });
});

describe("COMPUTER_REFRESH_MS", () => {
  it("redraws an open page faster than a machine can fall out of the window", () => {
    // Refreshing slower would let the page go on calling a machine online well after it stopped.
    expect(COMPUTER_REFRESH_MS).toBeLessThan(COMPUTER_ONLINE_WINDOW_MS);
  });
});

describe("computerStatus", () => {
  it("is online inside the window", () => {
    expect(computerStatus(ago(0), NOW)).toBe("ONLINE");
    expect(computerStatus(ago(COMPUTER_ONLINE_WINDOW_MS - 1), NOW)).toBe(
      "ONLINE",
    );
  });

  it("is offline at and past the window", () => {
    expect(computerStatus(ago(COMPUTER_ONLINE_WINDOW_MS), NOW)).toBe("OFFLINE");
    expect(computerStatus(ago(86_400_000), NOW)).toBe("OFFLINE");
  });

  it("is pending until the first ping", () => {
    expect(computerStatus(null, NOW)).toBe("PENDING");
  });

  it("defaults to the current time", () => {
    expect(computerStatus(new Date())).toBe("ONLINE");
  });
});

describe("formatLastSeen", () => {
  it.each([
    ["a few seconds", 30_000, "Néhány másodperce"],
    ["one minute", 60_000, "1 perce"],
    ["minutes", 15 * 60_000, "15 perce"],
    ["one hour", 3_600_000, "1 órája"],
    ["hours", 5 * 3_600_000, "5 órája"],
    ["one day", 86_400_000, "1 napja"],
    ["days", 5 * 86_400_000, "5 napja"],
  ])("renders %s", (_label, elapsed, expected) => {
    expect(formatLastSeen(ago(elapsed), NOW)).toBe(expected);
  });

  it("clamps a workstation clock that runs ahead", () => {
    expect(formatLastSeen(new Date(NOW.getTime() + 60_000), NOW)).toBe(
      "Néhány másodperce",
    );
  });

  it("defaults to the current time", () => {
    expect(formatLastSeen(new Date())).toBe("Néhány másodperce");
  });
});

describe("computerVerdict", () => {
  it("says that a machine without an agent is waiting for one", () => {
    expect(computerVerdict({ status: "PENDING", metadata: {} })).toEqual({
      tone: "OFFLINE",
      label: "Telepítésre vár",
      user: null,
    });
  });

  it("says only that an offline machine is offline", () => {
    expect(
      computerVerdict({
        status: "OFFLINE",
        // Whoever was signed in when it went quiet is not there now.
        metadata: { loggedInUser: "BSS\\nkovacs", locked: false },
      }),
    ).toEqual({ tone: "OFFLINE", label: "Offline", user: null });
  });

  it("is free when nobody is signed in", () => {
    expect(computerVerdict(online({ loggedInUser: null }))).toEqual({
      tone: "FREE",
      label: "Szabad",
      user: null,
    });
  });

  it("is free when the session is locked, since nobody is at it", () => {
    expect(
      computerVerdict(online({ loggedInUser: "BSS\\nkovacs", locked: true })),
    ).toEqual({ tone: "FREE", label: "Szabad", user: null });
  });

  it("names whoever is at the machine, without the domain", () => {
    expect(
      computerVerdict(online({ loggedInUser: "BSS\\nkovacs", locked: false })),
    ).toEqual({ tone: "BUSY", label: "Foglalt", user: "nkovacs" });
  });

  it("keeps a bare account name that carries no domain", () => {
    expect(computerVerdict(online({ loggedInUser: "nkovacs" })).user).toBe(
      "nkovacs",
    );
  });

  it("is free when the reported name came back empty", () => {
    expect(computerVerdict(online({ loggedInUser: "" }))).toEqual({
      tone: "FREE",
      label: "Szabad",
      user: null,
    });
  });

  it("says only online when the agent does not report the field", () => {
    expect(computerVerdict(online({}))).toEqual({
      tone: "IDLE",
      label: "Online",
      user: null,
    });
  });
});

describe("COMPUTER_TONE_STYLE", () => {
  it("covers every tone", () => {
    for (const tone of COMPUTER_TONES) {
      expect(COMPUTER_TONE_STYLE[tone].surface).toContain("bg-");
      expect(COMPUTER_TONE_STYLE[tone].text).toContain("text-");
    }
  });
});

describe("countFreeComputers", () => {
  it("counts what somebody could sit down at", () => {
    expect(
      countFreeComputers([
        online({ loggedInUser: null }),
        online({ loggedInUser: "BSS\\aszabo", locked: true }),
        online({ loggedInUser: "BSS\\nkovacs", locked: false }),
        online({}),
        { status: "OFFLINE", metadata: { loggedInUser: null } },
      ]),
    ).toBe(2);
  });

  it("is zero with nothing to count", () => {
    expect(countFreeComputers([])).toBe(0);
  });
});

describe("computerGauges", () => {
  it("labels every reported figure so none reads as free capacity", () => {
    expect(
      computerGauges({
        cpuPercent: 12.4,
        memoryPercent: 41.6,
        diskPercent: 78,
      }),
    ).toEqual([
      { label: "CPU-terhelés", percent: 12 },
      { label: "Foglalt memória", percent: 42 },
      { label: "Foglalt tárhely", percent: 78 },
    ]);
  });

  it("skips what the agent did not report", () => {
    expect(computerGauges({ memoryPercent: 41 })).toEqual([
      { label: "Foglalt memória", percent: 41 },
    ]);
  });

  it("keeps a genuine zero rather than dropping the row", () => {
    expect(computerGauges({ cpuPercent: 0 })).toEqual([
      { label: "CPU-terhelés", percent: 0 },
    ]);
  });

  it("is empty when there is no load at all", () => {
    expect(computerGauges({})).toEqual([]);
    expect(computerGauges({ os: "Windows 11 Pro" })).toEqual([]);
  });
});
