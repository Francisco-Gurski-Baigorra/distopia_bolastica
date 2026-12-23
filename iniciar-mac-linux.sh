#!/bin/sh
# Distopia Bolastica no Mac ou Linux: rode  sh iniciar-mac-linux.sh
# Para o link com nome (https://distopia-bolastica.loca.lt), rode  sh iniciar-mac-linux.sh nome
cd "$(dirname "$0")"
command -v node >/dev/null 2>&1 || { echo "Instale o Node.js em https://nodejs.org e rode de novo."; exit 1; }
if [ ! -f node_modules/.versao-distopia.json ] || ! cmp -s package.json node_modules/.versao-distopia.json; then
  npm install --omit=dev --no-audit --no-fund && cp package.json node_modules/.versao-distopia.json
fi
node server.js &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT INT TERM
sleep 1
# Cria o link para os amigos e so mostra quando ele estiver funcionando
node abrir-para-amigos.js "$1"
