@echo off
REM Double-click launcher for install-docker.ps1
REM
REM Two problems are solved here at once:
REM   1. Windows PowerShell refuses unsigned .ps1 files (execution policy)
REM   2. Docker Desktop needs administrator rights
REM
REM This wrapper re-launches the installer in an ELEVATED window (UAC prompt)
REM with -ExecutionPolicy Bypass, and keeps that window open afterwards so any
REM error message can be read instead of vanishing.

setlocal
set "PS1=%~dp0install-docker.ps1"

if not exist "%PS1%" (
    echo [X] Cannot find the installer at:
    echo     %PS1%
    pause
    exit /b 1
)

echo Launching the Docker Desktop installer with administrator rights...
echo (a User Account Control prompt will appear - choose Yes)

powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-NoExit','-File','%PS1%'"

if errorlevel 1 (
    echo.
    echo [X] Elevation was cancelled or refused.
    pause
    exit /b 1
)

endlocal
