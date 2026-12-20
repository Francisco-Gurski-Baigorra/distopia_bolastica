#!/bin/sh
# MeuCord no Mac ou Linux: rode  sh iniciar-mac-linux.sh
cd "$(dirname "$0")"
command -v node >/dev/null 2>&1 || { echo "Instale o Node.js em https://nodejs.org e rode de novo."; exit 1; }
[ -d node_modules ] || npm install --omit=dev --no-audit --no-fund
node server.js &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT INT TERM
sleep 1
if command -v cloudflared >/dev/null 2>&1; then
  echo ""
  echo "Mande para seus amigos o endereco .trycloudflare.com que aparecer abaixo:"
  cloudflared tunnel --url http://localhost:3000
else
  echo ""
  echo "Para seus amigos entrarem, instale o cloudflared (Mac: brew install cloudflared)"
  echo "e rode este arquivo de novo. Por enquanto, abra http://localhost:3000"
  wait $SERVIDOR
fi
