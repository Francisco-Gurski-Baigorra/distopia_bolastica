@echo off
cd /d "%~dp0"
title MeuCord - servidor
set "PATH=%SystemRoot%\System32;%SystemRoot%;%SystemRoot%\System32\Wbem;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\nodejs;%APPDATA%\npm;%PATH%"
chcp 65001 >nul 2>nul

node -v >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Nao encontrei o Node.js neste computador.
  echo  1. Instale a versao LTS em https://nodejs.org
  echo  2. Reinicie o computador
  echo  3. Abra este arquivo de novo
  echo.
  pause
  exit /b
)

echo Node.js encontrado:
node -v

if not exist node_modules (
  echo.
  echo Instalando o MeuCord pela primeira vez, aguarde...
  call npm install --omit=dev --no-audit --no-fund
)

start "" http://localhost:3000
node server.js
pause
