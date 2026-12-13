import { afterEach, describe, expect, it, vi } from "vitest";
import { displayedAddresses } from "@/lib/computer-addresses";

const LAN = "192.168.6.14";
const PUBLIC = "203.0.113.83";
const OTHER = "10.0.0.5";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("displayedAddresses", () => {
  it.each([
    [
      "keeps the matching ones, in the order of the subnets",
      "192.168.6.0/24,203.0.113.0/24",
      [OTHER, PUBLIC, LAN],
      [LAN, PUBLIC],
    ],
    [
      "follows a changed order",
      "203.0.113.0/24,192.168.6.0/24",
      [OTHER, PUBLIC, LAN],
      [PUBLIC, LAN],
    ],
    [
      "falls back to all when none matches",
      "172.16.0.0/12",
      [OTHER, LAN],
      [OTHER, LAN],
    ],
    ["shows all without subnets", "", [OTHER, LAN], [OTHER, LAN]],
    [
      "tolerates spaces around the entries",
      " 192.168.6.0/24 , 172.16.0.0/12 ",
      [PUBLIC, LAN],
      [LAN],
    ],
    [
      "shows all when an entry is malformed, even if another matches",
      "192.168.6.0,203.0.113.0/24",
      [PUBLIC, LAN],
      [PUBLIC, LAN],
    ],
    [
      "names an address in two overlapping subnets once",
      "192.168.6.0/24,192.168.0.0/16",
      [LAN],
      [LAN],
    ],
  ])("%s", (_label, subnets, reported, expected) => {
    vi.stubEnv("COMPUTER_SUBNETS", subnets);
    expect(displayedAddresses(reported)).toEqual(expected);
  });

  it("shows all when the variable is missing", () => {
    vi.stubEnv("COMPUTER_SUBNETS", undefined);
    expect(displayedAddresses([OTHER, LAN])).toEqual([OTHER, LAN]);
  });
});
