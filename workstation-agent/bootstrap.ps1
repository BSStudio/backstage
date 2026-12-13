#Requires -Version 5.1

# Downloads the Backstage workstation agent at -Ref and installs it. See README.md.

[CmdletBinding()]
param(
    [string]$Ref = 'main',
    [string]$BaseUrl,
    [string]$Code,
    [ValidateRange(30, 3600)][int]$IntervalSeconds = 60,
    [switch]$Update,
    [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'

$Repo = 'BSStudio/backstage'

# Windows PowerShell 5.1 on an older .NET still enumerates TLS 1.0, which GitHub refuses.
# SystemDefault (0) is left alone rather than overwritten: it is what lets Windows negotiate
# TLS 1.3, and assigning Tls12 over it would pin this process below what the OS already offers.
if ([Net.ServicePointManager]::SecurityProtocol -ne 0) {
    [Net.ServicePointManager]::SecurityProtocol =
        [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
}

# This script runs from memory and so under any policy, but the installer it fetches is a file,
# and a workstation's default policy is Restricted. Process scope dies with this session and
# leaves the machine's own setting alone.
Set-ExecutionPolicy Bypass -Scope Process -Force

# `#Requires -RunAsAdministrator` is not enforced on a script run from memory, so the check is
# explicit. Without it the failure lands halfway through, on the first icacls.
$principal = New-Object Security.Principal.WindowsPrincipal(
    [Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Run this from an elevated PowerShell (Run as administrator).'
}

if (-not $Uninstall -and -not $Update -and -not ($BaseUrl -and $Code)) {
    throw 'Get the install command of this computer from Backstage.'
}

Write-Host "Downloading the Backstage agent from $Repo@$Ref"

$staging = Join-Path ([IO.Path]::GetTempPath()) ("backstage-agent-" + [Guid]::NewGuid().ToString('n'))
New-Item -ItemType Directory -Path $staging -Force | Out-Null

try {
    foreach ($file in @('backstage-agent.ps1', 'install-agent.ps1')) {
        Invoke-WebRequest -UseBasicParsing -TimeoutSec 30 `
            -Uri "https://raw.githubusercontent.com/$Repo/$Ref/workstation-agent/$file" `
            -OutFile (Join-Path $staging $file)
    }

    $installer = Join-Path $staging 'install-agent.ps1'

    if ($Uninstall) {
        & $installer -Uninstall
        return
    }

    if ($Update) {
        & $installer -Update -AgentVersion $Ref
        return
    }

    & $installer -BaseUrl $BaseUrl -Code $Code -IntervalSeconds $IntervalSeconds -AgentVersion $Ref
}
finally {
    Remove-Item -Path $staging -Recurse -Force -ErrorAction SilentlyContinue
}
