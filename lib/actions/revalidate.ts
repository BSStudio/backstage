import { revalidatePath } from "next/cache";

// Every list is a slice of the same rows and a mutation can move a member between them,
// so all four are refreshed rather than each caller guessing which ones it touched.
const MEMBER_LIST_PATHS = [
  "/members",
  "/members/alumni",
  "/members/archived",
  "/members/leadership",
];

export function revalidateMembers(...ids: string[]): void {
  for (const path of MEMBER_LIST_PATHS) revalidatePath(path);
  for (const id of ids) revalidatePath(`/members/${id}`);
}
