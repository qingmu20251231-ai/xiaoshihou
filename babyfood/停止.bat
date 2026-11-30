@echo off
setlocal
node "%~dp0local.js" stop
if errorlevel 1 (
  pause
  exit /b 1
)
