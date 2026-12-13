import { BlockList } from "node:net";
import { z } from "zod";

const SubnetsSchema = z.array(z.string().trim().pipe(z.cidrv4()));

/** None when any entry is malformed. */
function preferredSubnets(): BlockList[] {
  const { data = [] } = SubnetsSchema.safeParse(
    process.env.COMPUTER_SUBNETS?.split(","),
  );
  return data.map((cidr) => {
    const [network, prefix] = cidr.split("/");
    const subnet = new BlockList();
    subnet.addSubnet(network, Number(prefix), "ipv4");
    return subnet;
  });
}

/** The addresses inside `COMPUTER_SUBNETS`, in its order, or all of them when none is. */
export function displayedAddresses(addresses: string[]): string[] {
  const preferred = preferredSubnets().flatMap((subnet) =>
    addresses.filter((address) => subnet.check(address)),
  );
  return preferred.length > 0 ? [...new Set(preferred)] : addresses;
}
