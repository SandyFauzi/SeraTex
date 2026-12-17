@echo off
rem SeraTex Setup: double-click it once.
rem Uses the Python and LaTeX already on this computer. Whatever is missing
rem is installed as a portable copy in the runtime\ folder.
setlocal
title SeraTex Setup
cd /d "%~dp0"

rem This happens if SETUP was opened from inside the ZIP.
if exist "%~dp0setup\setup.ps1" goto run
echo Some SeraTex files are missing.
echo Extract the whole ZIP first, then run SETUP from the extracted folder.
echo.
pause
exit /b 1

:run

rem After a failure, setup.ps1 holds its own window open. If it succeeds,
rem SeraTex opens right away and this window closes.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup\setup.ps1" %*
