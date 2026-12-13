import { BlockList } from "node:net";
import { z } from "zod";

// Separate from `lib/computers.ts` because client components import that one, and this
// reads the environment.

// An entry that is not a subnet is skipped, so a typo cannot take the page down.
function preferredSubnets(): BlockList[] {
  return (process.env.COMPUTER_SUBNETS ?? "").split(",").flatMap((entry) => {
    const parsed = z.cidrv4().safeParse(entry.trim());
    if (!parsed.success) return [];

    const [network, prefix] = parsed.data.split("/");
    const subnet = new BlockList();
    subnet.addSubnet(network, Number(prefix), "ipv4");
    return [subnet];
  });
}

/** The addresses inside `COMPUTER_SUBNETS`, in its order, or all of them when none is. */
export function displayedAddresses(addresses: string[]): string[] {
  const preferred = preferredSubnets().flatMap((subnet) =>
    addresses.filter((address) => subnet.check(address)),
  );
  return preferred.length > 0 ? [...new Set(preferred)] : addresses;
}
