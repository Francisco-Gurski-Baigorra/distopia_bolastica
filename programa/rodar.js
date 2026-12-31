'use strict';
// Roda um arquivo da pasta do servidor (server.js ou abrir-para-amigos.js) num processo separado da janela.
// As peças de fora (express e socket.io) vêm junto com o programa: não precisa do Node.js nem do "npm install".
const Module = require('module');
const path = require('path');

const [pasta, arquivo] = process.argv.slice(2);
process.env.NODE_PATH = path.join(__dirname, 'pecas', 'node_modules');
Module._initPaths();
process.chdir(pasta);
// pedido para fechar com calma: o "exit" grava o que faltava e fecha os programas do link
process.parentPort.on('message', ({ data }) => { if (data && data.cmd === 'sair') process.exit(0); });
require(path.join(pasta, arquivo));
