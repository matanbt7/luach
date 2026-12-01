@echo off
chcp 65001 >nul
title Luach - install the shul board
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "apps\windows\install.ps1"
pause
