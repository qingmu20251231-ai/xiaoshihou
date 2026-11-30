@echo off
setlocal
node "%~dp0local.js" start %*
if errorlevel 1 (
  pause
  exit /b 1
)
