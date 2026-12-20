@echo off
title Distopia Bolastica - pasta de dados
if not exist "%APPDATA%\Distopia Bolastica" mkdir "%APPDATA%\Distopia Bolastica"
start "" explorer "%APPDATA%\Distopia Bolastica"
