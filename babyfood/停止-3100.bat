@echo off
setlocal
set PORT=3100
node "%~dp0local.js" stop %*
pause
