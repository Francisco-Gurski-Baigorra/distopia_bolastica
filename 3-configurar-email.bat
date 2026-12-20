@echo off
cd /d "%~dp0"
title Distopia Bolastica - configurar e-mail
set "PATH=%SystemRoot%\System32;%SystemRoot%;%SystemRoot%\System32\Wbem;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\nodejs;%APPDATA%\npm;%PATH%"
chcp 65001 >nul 2>nul

node -v >nul 2>nul
if errorlevel 1 (
  echo  Nao encontrei o Node.js. Instale em https://nodejs.org
  pause
  exit /b
)
if not exist node_modules\nodemailer (
  echo Preparando, aguarde um pouquinho...
  call npm install --omit=dev --no-audit --no-fund
  copy /y package.json node_modules\.versao-distopia.json >nul 2>nul
)
node configurar-email.js
pause
