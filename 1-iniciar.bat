@echo off
cd /d "%~dp0"
title Distopia Bolastica - servidor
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

rem Instala (ou atualiza) as pecas do servidor quando for a primeira vez ou quando a versao mudar
set "PRECISA="
if not exist node_modules set "PRECISA=1"
if not exist node_modules\.versao-distopia.json set "PRECISA=1"
if exist node_modules\.versao-distopia.json (
  fc /b package.json node_modules\.versao-distopia.json >nul 2>nul || set "PRECISA=1"
)
if defined PRECISA (
  echo.
  echo Preparando o Distopia Bolastica, aguarde um pouquinho...
  call npm install --omit=dev --no-audit --no-fund
  copy /y package.json node_modules\.versao-distopia.json >nul 2>nul
)

start "" http://localhost:3000
node server.js
pause
