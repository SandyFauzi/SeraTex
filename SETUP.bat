@echo off
rem Setup SeraTex: klik dua kali sekali saja.
rem Memakai Python dan LaTeX yang sudah ada di laptop; yang belum ada
rem dipasang sebagai versi portabel ke folder runtime\.
setlocal
title SeraTex Setup
cd /d "%~dp0"

rem Bila gagal, setup.ps1 menahan jendelanya sendiri; bila berhasil,
rem SeraTex langsung dibuka dan jendela ini tertutup.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup\setup.ps1" %*
