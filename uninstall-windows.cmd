@echo off
chcp 65001 >nul
title Luach - uninstall
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "apps\windows\uninstall.ps1"
pause
