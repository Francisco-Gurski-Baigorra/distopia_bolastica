@echo off
cd /d "%~dp0"
title Distopia Bolastica - link com nome
set "PATH=%SystemRoot%\System32;%SystemRoot%;%SystemRoot%\System32\Wbem;%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\nodejs;%APPDATA%\npm;%PATH%"
chcp 65001 >nul 2>nul

node -v >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Nao encontrei o Node.js neste computador. Instale em https://nodejs.org
  echo.
  pause
  exit /b
)

echo.
echo  Este arquivo cria um link com o nome do servidor:
echo     https://distopia-bolastica.loca.lt
echo  Deixe a janela "1-iniciar" aberta tambem.
echo  Se o link com nome der problema, use o 2-abrir-para-amigos (mais estavel).
node abrir-com-nome.js
pause
