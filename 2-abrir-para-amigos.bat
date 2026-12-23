@echo off
cd /d "%~dp0"
title Distopia Bolastica - link para os amigos
set "PATH=%SystemRoot%\System32;%SystemRoot%;%SystemRoot%\System32\Wbem;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\nodejs;%LOCALAPPDATA%\Microsoft\WindowsApps;%LOCALAPPDATA%\Microsoft\WinGet\Links;%ProgramFiles%\cloudflared;%ProgramFiles(x86)%\cloudflared;%PATH%"
chcp 65001 >nul 2>nul

node -v >nul 2>nul
if errorlevel 1 (
  echo  Nao encontrei o Node.js. Abra primeiro o arquivo 1-iniciar.
  pause
  exit /b
)

cloudflared --version >nul 2>nul
if errorlevel 1 (
  echo Instalando o cloudflared, que cria o link seguro https para seus amigos...
  winget install --id Cloudflare.cloudflared -e --accept-source-agreements --accept-package-agreements
)

rem Cria o link e so mostra quando ele estiver funcionando
node abrir-para-amigos.js
pause
