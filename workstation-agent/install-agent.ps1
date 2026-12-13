#Requires -Version 5.1
#Requires -PSEdition Desktop
#Requires -RunAsAdministrator

# Installs the Backstage workstation agent as a SYSTEM scheduled task. See README.md.

[CmdletBinding(DefaultParameterSetName = 'Install')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Install')][string]$BaseUrl,
    [Parameter(Mandatory, ParameterSetName = 'Install')][string]$Code,
    [Parameter(ParameterSetName = 'Install')][ValidateRange(30, 3600)][int]$IntervalSeconds = 60,
    [Parameter(ParameterSetName = 'Install')]
    [Parameter(ParameterSetName = 'Update')][string]$AgentVersion = 'dev',
    [Parameter(Mandatory, ParameterSetName = 'Update')][switch]$Update,
    [Parameter(Mandatory, ParameterSetName = 'Uninstall')][switch]$Uninstall
)

$ErrorActionPreference = 'Stop'

# Only administrators can create folders here, so nobody can keep access to this one by
# creating it first.
$InstallDir = "$env:ProgramFiles\BSS\backstage-agent"
$ConfigPath = Join-Path $InstallDir 'config.json'
$SecretPath = Join-Path $InstallDir 'secret.dat'
$TaskName = 'BSS Backstage Agent'
$EventSource = 'BackstageAgent'
$AgentScript = 'backstage-agent.ps1'

# Unregistering the task does not stop the powershell.exe it already started, and
# -DisallowHardTerminate means asking the task to stop may not either. The agent is an endless
# loop holding its config and its token in memory, so a survivor keeps pinging from a machine
# with nothing installed on it, and a reinstall stacks a second one alongside.
# The owner is checked as well as the path: an administrator who pasted a snippet naming the
# install directory has it in their own shell's command line, and matching on text alone kills
# the console the uninstall is being typed into. S-1-5-18 is SYSTEM, and unlike the account name
# it is not localised.
function Stop-RunningAgents {
    Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
        Where-Object {
            # Under any root: older versions were installed into ProgramData.
            if (-not ($_.CommandLine -and $_.CommandLine -like "*\BSS\backstage-agent\$AgentScript*")) { return $false }
            # A process that exits between the enumeration and this call raises a terminating
            # CimException under $ErrorActionPreference = 'Stop', which would abort the install
            # or the uninstall around it rather than skip one row.
            $sid = $null
            try { $sid = (Invoke-CimMethod -InputObject $_ -MethodName GetOwnerSid).Sid } catch { }
            # An owner that will not resolve is treated as a match rather than skipped: only the
            # install path reaches here, and a console can always read its own owner, so this
            # cannot fall back onto the administrator running the uninstall.
            $sid -eq 'S-1-5-18' -or [string]::IsNullOrEmpty($sid)
        } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

# ─── Uninstall ───────────────────────────────────────────────────────────────

if ($Uninstall) {
    # Unregister first, so nothing relaunches what is about to be killed.
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    Stop-RunningAgents
    Remove-Item -Path $InstallDir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-EventLog -Source $EventSource -ErrorAction SilentlyContinue
    Write-Host "Removed. Delete the computer in Backstage to revoke its token."
    return
}

if ($Update -and -not ((Test-Path $ConfigPath) -and (Test-Path $SecretPath))) {
    throw 'There is no agent to update on this computer. Get its install command from Backstage.'
}

# ─── Folder and event source ─────────────────────────────────────────────────

New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null

# The ACL is the real boundary around the credential, so it is set before the secret lands.
# SIDs rather than names: "Administrators" is localised, S-1-5-32-544 is not.
# $ErrorActionPreference does not cover a native exit code, and a directory under Program Files
# inherits Users:(RX) — so an unchecked failure here leaves the secret readable by anyone.
icacls $InstallDir /inheritance:r /grant '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Could not restrict access to $InstallDir." }

if (-not [Diagnostics.EventLog]::SourceExists($EventSource)) {
    New-EventLog -LogName Application -Source $EventSource
}

# ─── Config and token ────────────────────────────────────────────────────────

# Before the running agent is stopped, so that a bad code or config leaves it running.
if ($Update) {
    $config = Get-Content -Path $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $config.agentVersion = $AgentVersion
}
else {
    $BaseUrl = $BaseUrl.TrimEnd('/')

    try {
        $enrolled = Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/computers/enroll" -TimeoutSec 30 `
            -ContentType 'application/json' -Body (@{ code = $Code } | ConvertTo-Json)
    }
    catch {
        if ($_.Exception.Response.StatusCode -eq 401) {
            throw 'This install command has expired or was already used. Get a new one from Backstage.'
        }
        throw
    }

    $config = [pscustomobject]@{
        baseUrl         = $BaseUrl
        computerId      = $enrolled.computerId
        intervalSeconds = $IntervalSeconds
        agentVersion    = $AgentVersion
    }
}

# ─── Files ───────────────────────────────────────────────────────────────────

# Unregistered before it is killed, or the repeating trigger relaunches the agent onto the
# half-written config and secret below. Register-ScheduledTask puts the task back at the end.
Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue

# Before the script it is running is overwritten, and before a second copy can outlive this one.
Stop-RunningAgents

Copy-Item -Path (Join-Path $PSScriptRoot 'backstage-agent.ps1') -Destination $InstallDir -Force

# -Update has no other copy of the config, so a failed write must not touch it.
$config | ConvertTo-Json | Set-Content -Path "$ConfigPath.new" -Encoding UTF8
Move-Item -Path "$ConfigPath.new" -Destination $ConfigPath -Force

# DPAPI at machine scope, because the agent has to decrypt this with no human present. That
# puts it within reach of anything running as local admin — the ACL above is what keeps
# everyone else out, and deleting the computer in Backstage is what revokes it.
if (-not $Update) {
    Add-Type -AssemblyName System.Security
    [IO.File]::WriteAllBytes(
        $SecretPath,
        [Security.Cryptography.ProtectedData]::Protect(
            [Text.Encoding]::UTF8.GetBytes($enrolled.token), $null, 'LocalMachine'))
}

# ─── Scheduled task ──────────────────────────────────────────────────────────

$action = New-ScheduledTaskAction `
    -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" `
    -Argument ('-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden ' +
        "-File `"$InstallDir\backstage-agent.ps1`"")

# Two triggers, because they cover different deaths. RestartCount below only fires when the
# task *fails*; the repeating trigger is what picks the agent back up after a silent exit or
# an outright kill, and IgnoreNew keeps it from starting a second copy.
$triggers = @(
    (New-ScheduledTaskTrigger -AtStartup),
    (New-ScheduledTaskTrigger -Once -At (Get-Date) `
        -RepetitionInterval (New-TimeSpan -Minutes 5) `
        -RepetitionDuration (New-TimeSpan -Days 3650))
)

# SYSTEM is what makes this independent of who is signed in, and what puts it out of reach of
# a member who wants it gone: a standard user cannot terminate a SYSTEM process. A local
# administrator still can, and nothing here changes that.
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest

$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -DisallowHardTerminate `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $triggers `
    -Principal $principal -Settings $settings -Force | Out-Null

Start-ScheduledTask -TaskName $TaskName

Write-Host ""
Write-Host "Installed $AgentVersion as '$TaskName', reporting as '$($config.computerId)' every $($config.intervalSeconds) seconds."
Write-Host "Check it: Get-WinEvent -FilterHashtable @{LogName='Application'; ProviderName='$EventSource'} -MaxEvents 10"
