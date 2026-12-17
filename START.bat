@echo off
rem Starts SeraTex: the local server, then the browser.
rem Keep this window open while using SeraTex.
setlocal
title SeraTex
cd /d "%~dp0"

rem This happens if START was opened from inside the ZIP.
if exist "%~dp0app\server.py" goto find_python
echo Some SeraTex files are missing.
echo Extract the whole ZIP first, then run START from the extracted folder.
echo.
pause
exit /b 1

:find_python

rem 1. The portable Python from setup.
set "PYTHON_EXE=%~dp0runtime\python\python.exe"
if exist "%PYTHON_EXE%" goto run

rem 2. The Python on this computer that setup chose.
set "PYTHON_EXE="
if exist "%~dp0runtime\python-path.txt" set /p PYTHON_EXE=<"%~dp0runtime\python-path.txt"
if not defined PYTHON_EXE goto search_path
if exist "%PYTHON_EXE%" goto run

rem 3. The Python in PATH. It is really started, because Windows has a
rem    fake python.exe that only opens the Microsoft Store.
:search_path
python -c "import http.server" >nul 2>nul
if errorlevel 1 goto no_python
set "PYTHON_EXE=python"
goto run

:no_python
echo SeraTex is not set up yet.
echo Run SETUP first.
echo.
pause
exit /b 1

:run
"%PYTHON_EXE%" -B "%~dp0app\server.py" %*

rem After a normal stop, the window closes right away. After an error it
rem stays open, so the message can be read.
if errorlevel 1 pause
