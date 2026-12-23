@echo off
cd /d "%~dp0"
title Distopia Bolastica - link com nome
set "PATH=%SystemRoot%\System32;%SystemRoot%;%SystemRoot%\System32\Wbem;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\nodejs;%APPDATA%\npm;%PATH%"
chcp 65001 >nul 2>nul

node -v >nul 2>nul
if errorlevel 1 (
  echo  Nao encontrei o Node.js. Abra primeiro o arquivo 1-iniciar.
  pause
  exit /b
)

echo.
echo  Este arquivo cria o link com nome:  https://distopia-bolastica.loca.lt
echo  Para o link de sempre, use o 2-abrir-para-amigos.
node abrir-para-amigos.js nome
pause
