@echo off
chcp 65001 >nul
title Luach - shul board demo
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 22 or newer is required: https://nodejs.org & pause & exit /b 1)
if not exist node_modules (
  echo Installing packages, first run only...
  call npm install || (pause & exit /b 1)
)
call npm run demo
pause
