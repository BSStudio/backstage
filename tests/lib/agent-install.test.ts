import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentInstallCommand, agentUpdateCommand } from "@/lib/agent-install";

beforeEach(() => {
  vi.stubEnv("APP_URL", "https://backstage.test/");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("agentInstallCommand", () => {
  it("installs the release this server runs", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "1.5.0");

    expect(agentInstallCommand("-c0de")).toBe(
      "& ([scriptblock]::Create((irm https://raw.githubusercontent.com/BSStudio/backstage/v1.5.0/workstation-agent/bootstrap.ps1)))" +
        " -Ref 'v1.5.0' -BaseUrl 'https://backstage.test' -Code '-c0de'",
    );
  });

  it("falls back to main in development", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_VERSION", undefined);

    expect(agentInstallCommand("c0de")).toContain("-Ref 'main'");
  });
});

describe("agentUpdateCommand", () => {
  it("updates to the release this server runs without a code", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "1.5.0");

    expect(agentUpdateCommand()).toBe(
      "& ([scriptblock]::Create((irm https://raw.githubusercontent.com/BSStudio/backstage/v1.5.0/workstation-agent/bootstrap.ps1)))" +
        " -Ref 'v1.5.0' -Update",
    );
  });
});
