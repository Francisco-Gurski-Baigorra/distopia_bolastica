'use strict';
// O que o programa lembra de uma vez para outra: o link, a pasta do servidor, o tamanho da janela...
// (a conta e as preferências de cada um ficam na página, como no navegador)
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const arquivo = path.join(app.getPath('userData'), 'programa.json');
let dados = {};
try { dados = JSON.parse(fs.readFileSync(arquivo, 'utf8')) || {}; } catch { /* primeira vez */ }

function gravar() {
  try {
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFileSync(arquivo + '.tmp', JSON.stringify(dados, null, 2));
    fs.renameSync(arquivo + '.tmp', arquivo);
  } catch (e) { console.error('Ajustes:', e.message); }
}

module.exports = {
  ler: (chave, padrao = null) => (dados[chave] === undefined ? padrao : dados[chave]),
  guardar(chave, valor) {
    if (valor === null || valor === undefined) delete dados[chave]; else dados[chave] = valor;
    gravar();
  },
};
