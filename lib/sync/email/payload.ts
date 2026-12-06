import { isActiveDirectoryConfigured } from "@/lib/active-directory/config";
import { appOrigin } from "@/lib/app-url";
import type { DataReviewEmailInput } from "@/lib/email/data-review";
import type { WelcomeEmailInput } from "@/lib/email/welcome";

export interface WelcomeEmailSource {
  firstName: string;
}

// Normalised like `authentikRequest` does, so a trailing slash cannot reach an href.
function authentikUrl(): string {
  const url = process.env.AUTHENTIK_URL;
  if (!url) {
    throw new Error("Missing AUTHENTIK_URL, needed by the welcome email");
  }
  return url.replace(/\/+$/, "");
}

export function buildWelcomeEmail(
  member: WelcomeEmailSource,
  username: string,
  mailingListAddress: string | null,
): WelcomeEmailInput {
  return {
    firstName: member.firstName,
    username,
    portalUrl: appOrigin(),
    loginUrl: authentikUrl(),
    mailingListAddress,
    workstationLogin: isActiveDirectoryConfigured(),
  };
}

export function buildDataReviewEmail(member: {
  firstName: string;
}): DataReviewEmailInput {
  return { firstName: member.firstName, portalUrl: appOrigin() };
}
