<#
.SYNOPSIS
    Installs Docker Desktop for RO-Wise. Requires an elevated PowerShell.

.DESCRIPTION
    Docker Desktop needs two Windows features (WSL 2 + Virtual Machine Platform),
    a kernel update and a reboot. This script is written as two phases so the
    reboot cannot leave the machine in a half-configured state:

      Phase 1  enable virtualisation features, then ask for a reboot
      Phase 2  (after reboot) install and start Docker Desktop

    The script detects which phase is needed and is safe to re-run.

.EXAMPLE
    # Easiest: double-click scripts\install-docker.cmd
    # (it bypasses the execution policy and requests elevation for you)

    # Or from an Administrator PowerShell:
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-docker.ps1

.NOTES
    Windows blocks unsigned .ps1 files under RemoteSigned/AllSigned policy. If you
    see "is not digitally signed", you launched the script without -ExecutionPolicy
    Bypass — use the .cmd wrapper or the command above.

.NOTES
    Roughly 700 MB of download. Virtualisation must be enabled in BIOS/UEFI.
#>

$ErrorActionPreference = 'Stop'

function Test-Elevated {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Write-Step($message) { Write-Host "`n==> $message" -ForegroundColor Cyan }
function Write-Ok($message) { Write-Host "    $message" -ForegroundColor Green }
function Write-Warn($message) { Write-Host "    $message" -ForegroundColor Yellow }

if (-not (Test-Elevated)) {
    Write-Host "This script must run as Administrator." -ForegroundColor Red
    Write-Host "Right-click PowerShell → 'Run as administrator', then run:"
    Write-Host "  cd '$PSScriptRoot\..'"
    Write-Host "  .\scripts\install-docker.ps1"
    exit 1
}

Write-Host @'
  ____   ___        __        ___
 |  _ \ / _ \      / /  _  __(_)___ ___
 | |_) | | | |    / /  | |/ / / __/ _ \
 |  _ <| |_| |   / /   |   <| \__ \  __/
 |_| \_\\___/   /_/    |_|\_\_|___/\___|
      Docker Desktop installer
'@ -ForegroundColor DarkCyan

# ── Phase 1: Windows features ────────────────────────────────────────────────
$wslFeature = Get-WindowsOptionalFeature -Online -FeatureName Microsoft-Windows-Subsystem-Linux
$vmFeature = Get-WindowsOptionalFeature -Online -FeatureName VirtualMachinePlatform

if ($wslFeature.State -ne 'Enabled' -or $vmFeature.State -ne 'Enabled') {
    Write-Step 'Enabling WSL 2 requirements (a reboot follows)'

    if ($wslFeature.State -ne 'Enabled') {
        Enable-WindowsOptionalFeature -Online -FeatureName Microsoft-Windows-Subsystem-Linux -All -NoRestart | Out-Null
        Write-Ok 'Microsoft-Windows-Subsystem-Linux enabled'
    } else {
        Write-Ok 'Microsoft-Windows-Subsystem-Linux already enabled'
    }

    if ($vmFeature.State -ne 'Enabled') {
        Enable-WindowsOptionalFeature -Online -FeatureName VirtualMachinePlatform -All -NoRestart | Out-Null
        Write-Ok 'VirtualMachinePlatform enabled'
    } else {
        Write-Ok 'VirtualMachinePlatform already enabled'
    }

    Write-Warn ''
    Write-Warn 'Reboot now, then run this script again to install Docker Desktop:'
    Write-Warn '  Restart-Computer'
    exit 0
}

Write-Ok 'Virtualisation features already enabled'

# ── Phase 2: WSL kernel + Docker Desktop ─────────────────────────────────────
Write-Step 'Updating the WSL 2 kernel'
try {
    wsl --update | Out-Host
    wsl --set-default-version 2 | Out-Host
    Write-Ok 'WSL 2 ready'
} catch {
    Write-Warn "wsl --update failed: $($_.Exception.Message) — continuing, Docker will retry at first start"
}

if (Get-Command docker -ErrorAction SilentlyContinue) {
    Write-Step 'Docker is already installed'
    docker --version | Out-Host
    exit 0
}

$installer = Join-Path $env:TEMP 'DockerDesktopInstaller.exe'
$url = 'https://desktop.docker.com/win/main/amd64/Docker%20Desktop%20Installer.exe'

Write-Step 'Downloading Docker Desktop (about 600 MB)'
$ProgressPreference = 'SilentlyContinue'
Invoke-WebRequest -Uri $url -OutFile $installer -UseBasicParsing
Write-Ok "downloaded to $installer"

Write-Step 'Installing Docker Desktop (this takes several minutes)'
$process = Start-Process -FilePath $installer `
    -ArgumentList 'install', '--quiet', '--accept-license', '--backend=wsl-2' `
    -Wait -PassThru
if ($process.ExitCode -ne 0) {
    Write-Warn "Installer exit code $($process.ExitCode) — check the Docker Desktop log in %TEMP%"
    exit $process.ExitCode
}

Write-Step 'Starting Docker Desktop'
$dockerExe = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
if (Test-Path $dockerExe) {
    Start-Process -FilePath $dockerExe
    Write-Ok 'started — the whale icon appears in the tray once the engine is ready'
}

Write-Host ''
Write-Host 'Done. Verify with:' -ForegroundColor Cyan
Write-Host '    docker --version'
Write-Host '    docker run --rm hello-world'
Write-Host ''
Write-Host 'Then bring up the project database with:' -ForegroundColor Cyan
Write-Host '    docker compose up -d'
Write-Host ''
Write-Warn 'A logout or reboot may still be required before WSL 2 works for your account.'
