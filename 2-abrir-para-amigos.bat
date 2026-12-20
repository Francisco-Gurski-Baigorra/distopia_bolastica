@echo off
cd /d "%~dp0"
title Distopia Bolastica - link para os amigos
set "PATH=%SystemRoot%\System32;%SystemRoot%;%SystemRoot%\System32\Wbem;%LOCALAPPDATA%\Microsoft\WindowsApps;%LOCALAPPDATA%\Microsoft\WinGet\Links;%ProgramFiles%\cloudflared;%ProgramFiles(x86)%\cloudflared;%PATH%"
chcp 65001 >nul 2>nul

cloudflared --version >nul 2>nul
if errorlevel 1 (
  echo Instalando o cloudflared, que cria o link seguro https para seus amigos...
  winget install --id Cloudflare.cloudflared -e --accept-source-agreements --accept-package-agreements
  echo.
  echo  Pronto! FECHE esta janela e abra este arquivo de novo.
  pause
  exit /b
)

echo.
echo  Deixe a janela "1-iniciar" aberta tambem.
echo  Logo abaixo vai aparecer um endereco terminando em  .trycloudflare.com
echo  Copie esse endereco e mande para seus amigos.
echo  Na primeira vez, cada um clica em "Criar conta" e escolhe usuario e senha.
echo  (Quer um link com o nome "distopia-bolastica"? Use o arquivo 2b-link-com-nome.)
echo  Para encerrar, feche esta janela.
echo.
cloudflared tunnel --url http://localhost:3000
pause
