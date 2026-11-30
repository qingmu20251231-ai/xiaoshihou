@echo off
setlocal
set PORT=3100
node "%~dp0local.js" start %*
if errorlevel 1 (
  pause
  exit /b 1
)
