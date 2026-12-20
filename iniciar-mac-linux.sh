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
if [ "$1" = "nome" ]; then
  node abrir-com-nome.js
elif command -v cloudflared >/dev/null 2>&1; then
  echo ""
  echo "Mande para seus amigos o endereco .trycloudflare.com que aparecer abaixo:"
  cloudflared tunnel --url http://localhost:3000
else
  echo ""
  echo "Para seus amigos entrarem, instale o cloudflared (Mac: brew install cloudflared)"
  echo "e rode este arquivo de novo, ou rode:  sh iniciar-mac-linux.sh nome"
  echo "Por enquanto, abra http://localhost:3000"
  wait $SERVIDOR
fi
