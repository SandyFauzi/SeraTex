@echo off
rem SeraTex: double-click to open it.
rem The first time, this prepares Python and LaTeX. After that, it starts the
rem local server and opens the browser. Keep the window open while using SeraTex.
setlocal
title SeraTex

rem The saved Python path is UTF-8.
chcp 65001 >nul

set "ROOT=%~dp0"
cd /d "%ROOT%"

rem This happens if SeraTex was opened from inside a ZIP.
if exist "%ROOT%app\server.py" goto check_setup
echo Some SeraTex files are missing.
echo Extract the whole ZIP first, then open SeraTex from the extracted folder.
echo.
pause
exit /b 1

:check_setup
set "SERVER_OPTIONS=%*"
set "SETUP_OPTIONS="

rem "SeraTex.bat --setup" runs setup again. Options for setup.ps1 can follow.
if /i not "%~1"=="--setup" goto check_ready
set "SERVER_OPTIONS="
set "SETUP_OPTIONS=%2 %3 %4 %5"
goto setup

:check_ready
call :find_python
if not defined PYTHON_EXE goto setup
if not exist "%ROOT%runtime\setup-done.txt" goto setup
goto run

:setup
rem After a failure, setup.ps1 holds the window open, so the message can be read.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%ROOT%app\setup.ps1" %SETUP_OPTIONS%
if errorlevel 1 exit /b 1

title SeraTex
call :find_python
if defined PYTHON_EXE goto run
echo Python was not found. Open SeraTex again to repeat the setup.
echo.
pause
exit /b 1

:run
"%PYTHON_EXE%" -B "%ROOT%app\server.py" %SERVER_OPTIONS%

rem After a normal stop, the window closes right away. After an error it
rem stays open, so the message can be read.
if errorlevel 1 pause
exit /b


:find_python
rem 1. The portable Python installed by setup.
set "PYTHON_EXE=%ROOT%runtime\python\python.exe"
if exist "%PYTHON_EXE%" exit /b

rem 2. The Python on this computer that setup chose. It may be gone, for
rem    example after copying the folder to another computer.
set "PYTHON_EXE="
if not exist "%ROOT%runtime\python-path.txt" exit /b
set /p PYTHON_EXE=<"%ROOT%runtime\python-path.txt"
if not defined PYTHON_EXE exit /b
if not exist "%PYTHON_EXE%" set "PYTHON_EXE="
exit /b
