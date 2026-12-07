import { redirect } from "next/navigation";
import { pageActor } from "@/lib/session";

// Only the breadcrumb of the confirmation page leads here.
export default async function EmailChangePage() {
  const actor = await pageActor();
  redirect(`/members/${actor.id}`);
}
