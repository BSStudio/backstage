import { appOrigin } from "@/lib/app-url";
import { releaseRef } from "@/lib/release-link";

const SCRIPTS_URL = "https://raw.githubusercontent.com/BSStudio/backstage";

export interface AgentInstall {
  name: string;
  command: string;
}

/** Installs the agent of the version this server runs, so the two always fit. */
export function agentInstallCommand(code: string): string {
  const ref = releaseRef(process.env.NEXT_PUBLIC_APP_VERSION ?? "dev");
  return [
    `& ([scriptblock]::Create((irm ${SCRIPTS_URL}/${ref}/workstation-agent/bootstrap.ps1)))`,
    `-Ref '${ref}'`,
    `-BaseUrl '${appOrigin()}'`,
    // Quoted because a code may start with a hyphen, which would make it a parameter name.
    `-Code '${code}'`,
  ].join(" ");
}
