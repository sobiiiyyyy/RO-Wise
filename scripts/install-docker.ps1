<#
.SYNOPSIS
    Installs Docker Desktop for RO-Wise. Requires an elevated PowerShell.

.DESCRIPTION
    Docker Desktop needs the WSL 2 runtime, the Virtual Machine Platform feature,
    and a reboot. This script is written in phases so a reboot cannot leave the
    machine half-configured:

      Phase 1  enable the Windows virtualisation features, then ask for a reboot
      Phase 2  repair/verify the WSL 2 runtime, install and start Docker Desktop

    It is idempotent and safe to re-run.

.EXAMPLE
    Easiest: double-click scripts\install-docker.cmd
    (it requests elevation and bypasses the execution policy for you)

    Or from an Administrator PowerShell:
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-docker.ps1

.NOTES
    Windows refuses unsigned .ps1 files under RemoteSigned/AllSigned policy. If
    you see "is not digitally signed", you launched it without -ExecutionPolicy
    Bypass - use the .cmd wrapper or the command above.

    Deliberately ASCII-only: Windows PowerShell 5.1 reads .ps1 files as ANSI, so
    curly quotes and dashes corrupt the parse.

    Roughly 900 MB of downloads (WSL MSI + Docker Desktop).
    Virtualisation must be enabled in BIOS/UEFI.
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
    Write-Host "Double-click scripts\install-docker.cmd instead, or open an elevated PowerShell."
    exit 1
}

Write-Host "  RO-Wise : Docker Desktop installer" -ForegroundColor DarkCyan

# ---------------------------------------------------------------------------
# Phase 1: Windows virtualisation features
# ---------------------------------------------------------------------------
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

# ---------------------------------------------------------------------------
# Phase 2a: WSL 2 runtime
#
# "wsl --update" cannot repair a WSL whose MSI registration is missing - it IS
# the broken component. Symptom:
#   WSL installation appears to be corrupted
#   (Error code: Wsl/CallMsi/Install/REGDB_E_CLASSNOTREG)
# The fix is to install the official wsl.x64.msi from Microsoft's GitHub release.
# ---------------------------------------------------------------------------

function Test-WslHealthy {
    try {
        $output = & wsl.exe --version 2>&1
        if ($LASTEXITCODE -ne 0) { return $false }
        # Collapse to text first: -match on an array returns matching elements.
        $text = ($output | Out-String)
        if ($text -match 'REGDB_E_CLASSNOTREG') { return $false }
        if ($text -match 'Class not registered') { return $false }
        return $true
    } catch {
        # wsl.exe missing entirely, or could not be launched.
        return $false
    }
}

function Get-WslInstaller {
    # Prefer a copy the repository already downloaded, so this step needs no network.
    $cacheDir = Join-Path $PSScriptRoot '..\.tools\wsl'
    $cached = Get-ChildItem $cacheDir -Filter 'wsl.*.x64.msi' -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($cached) {
        Write-Ok "using cached installer: $($cached.Name)"
        return $cached.FullName
    }

    Write-Step 'Downloading the WSL MSI from GitHub'
    $release = Invoke-RestMethod 'https://api.github.com/repos/microsoft/WSL/releases/latest' `
        -Headers @{ 'user-agent' = 'ro-wise-setup' }
    $asset = $release.assets | Where-Object { $_.name -like 'wsl.*.x64.msi' } | Select-Object -First 1
    if (-not $asset) { throw 'no wsl.*.x64.msi asset in the latest WSL release' }

    New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null
    $target = Join-Path $cacheDir $asset.name
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $target -UseBasicParsing
    Write-Ok "downloaded $($asset.name) ($([math]::Round($asset.size / 1MB)) MB)"
    return $target
}

if (Test-WslHealthy) {
    Write-Ok 'WSL 2 runtime already healthy'
    wsl --set-default-version 2 2>&1 | Out-Host
} else {
    Write-Step 'WSL runtime is not registered - repairing with the official MSI'
    Write-Warn 'This is the REGDB_E_CLASSNOTREG condition; wsl --update cannot fix it.'

    $msi = Get-WslInstaller
    Write-Step "Installing $([System.IO.Path]::GetFileName($msi))"
    $msiExit = (Start-Process msiexec.exe -ArgumentList "/i `"$msi`" /qn /norestart" -Wait -PassThru).ExitCode

    if ($msiExit -ne 0 -and $msiExit -ne 3010) {
        Write-Warn "WSL MSI installer exited with code $msiExit"
        Write-Warn 'Try removing any "Windows Subsystem for Linux" entry in Settings > Apps, then re-run.'
        exit $msiExit
    }

    if ($msiExit -eq 3010) {
        Write-Warn 'A reboot is required to finish the WSL installation.'
    }

    if (Test-WslHealthy) {
        Write-Ok 'WSL 2 runtime repaired'
        wsl --set-default-version 2 2>&1 | Out-Host
    } elseif ($msiExit -eq 3010) {
        Write-Warn 'Reboot, then run this script again to install Docker Desktop.'
        exit 0
    } else {
        Write-Warn 'WSL is still not healthy. Run "wsl --status" and share the output.'
        exit 1
    }
}

# ---------------------------------------------------------------------------
# Phase 2b: Docker Desktop
# ---------------------------------------------------------------------------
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
    Write-Warn "Installer exit code $($process.ExitCode) - check the Docker Desktop log in %TEMP%"
    exit $process.ExitCode
}

Write-Step 'Starting Docker Desktop'
$dockerExe = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
if (Test-Path $dockerExe) {
    Start-Process -FilePath $dockerExe
    Write-Ok 'started - the whale icon appears in the tray once the engine is ready'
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
