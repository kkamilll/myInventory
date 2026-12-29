@echo off
chcp 65001 >nul
title Magazynek
cd /d "%~dp0"

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [BLAD] Nie znaleziono Node.js. Zainstaluj Node.js 18+ z https://nodejs.org/
    pause
    exit /b 1
)

node "%~dp0src\server.js"
