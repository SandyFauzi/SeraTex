@echo off
rem Menjalankan SeraTex: server lokal lalu membuka browser.
rem Jendela ini harus tetap terbuka selama SeraTex dipakai.
setlocal
title SeraTex
cd /d "%~dp0"

rem Terjadi bila MULAI dibuka langsung dari dalam ZIP.
if exist "%~dp0app\server.py" goto find_python
echo Some SeraTex files are missing.
echo Extract the whole ZIP first, then run MULAI from the extracted folder.
echo.
pause
exit /b 1

:find_python

rem 1. Python portabel dari setup.
set "PYTHON_EXE=%~dp0runtime\python\python.exe"
if exist "%PYTHON_EXE%" goto run

rem 2. Python laptop yang dipilih setup.
set "PYTHON_EXE="
if exist "%~dp0runtime\python-path.txt" set /p PYTHON_EXE=<"%~dp0runtime\python-path.txt"
if not defined PYTHON_EXE goto search_path
if exist "%PYTHON_EXE%" goto run

rem 3. Python di PATH. Dicoba dijalankan, karena Windows menaruh
rem    python.exe palsu yang hanya membuka Microsoft Store.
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

rem Berhenti normal: jendela langsung tertutup. Berhenti karena galat:
rem jendela ditahan agar pesannya sempat dibaca.
if errorlevel 1 pause
