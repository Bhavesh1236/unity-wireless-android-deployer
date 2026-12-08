@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0OneClick-USB-To-Wireless.ps1" %*
pause
endlocal
