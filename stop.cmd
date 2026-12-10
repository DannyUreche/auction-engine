@echo off
rem Double-click to stop the API, the UI and the database (see start.ps1).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" -Stop
pause
