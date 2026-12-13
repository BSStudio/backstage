# Workstation agent

A heartbeat for one studio computer. It pings `POST /api/computers/ping` every minute and `/computers` renders what it reports: OS, CPU, memory, disk, IPv4 addresses and, on an editing station, who is using it, at the machine or over RDP.

Windows PowerShell 5.1, which every Windows box already has. Nothing to install but the scripts here.

## Install

1. On `/computers`, a leader adds the computer with **Számítógép hozzáadása**, or picks **Telepítőparancs** in the menu of one that is already there.
2. Paste the command into an **elevated** Windows PowerShell on that computer. It works once and for an hour.

The command downloads the scripts at the version Backstage runs and exchanges its code for the computer's own token. The first ping arrives within a minute.

Reinstalling works the same way. The agent already there keeps running until the code is exchanged, so an expired command breaks nothing. A command that fails after that has used up its code: get a new one.

To test a branch, replace the version in the command, both in the URL and after `-Ref`.

## Update

Pick **Agent frissítése** in the computer's menu on `/computers` and paste the command into an **elevated** Windows PowerShell on that computer. It installs the version Backstage runs and keeps the computer's token and settings, so it never expires and works on every computer that has an agent of v1.5.0 or newer. If it fails halfway, the agent is stopped: run the command again.

## What the installer sets up

Everything lands in `C:\Program Files\BSS\backstage-agent\`, readable only by SYSTEM and Administrators.

It runs as SYSTEM under a scheduled task named `BSS Backstage Agent`, so it starts before anyone logs on, survives logoff, and a standard user cannot stop it. It restarts itself on a crash, and a trigger every five minutes picks it back up if it is killed outright.

The version installed is reported with every ping, so an out-of-date workstation is visible from the portal.

## Check on it

```powershell
Get-ScheduledTask -TaskName 'BSS Backstage Agent'
Get-WinEvent -FilterHashtable @{LogName='Application'; ProviderName='BackstageAgent'} -MaxEvents 10
```

A healthy agent logs once at startup and stays quiet. A failing one logs the first failure of a run and then goes quiet too, so a weekend outage does not fill the log — it logs again when pings recover, naming how many were missed.

## When it will not ping

| Symptom | Cause |
| --- | --- |
| The installer says the command has expired or was already used | Get a new one from `/computers` |
| `401` in the event log | The computer was deleted from `/computers`, or a newer install command of it was run on another machine |
| Nothing in the event log | The installer did not finish |

## Uninstall

```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/BSStudio/backstage/main/workstation-agent/bootstrap.ps1))) -Uninstall
```

Kills the running agent — unregistering the task alone leaves it looping with its token in memory — then removes the task, the folder and the event source. Delete the computer from `/computers` too: that revokes its token, and otherwise it sits there offline forever.

## Remove an agent older than v1.5.0

Older agents were installed into `C:\ProgramData\BSS\backstage-agent\`. Nothing deletes that folder automatically: any user can create one there, and could trick an administrator's delete into removing other files. So do this only on a computer that had an older agent.

1. [Install](#install) the new agent, or [uninstall](#uninstall) if the computer no longer needs one. Either way the old agent stops.
2. Delete its folder from an **elevated** Windows PowerShell:

   ```powershell
   Remove-Item 'C:\ProgramData\BSS\backstage-agent' -Recurse -Force
   ```
