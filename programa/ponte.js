'use strict';
// O pouquinho do programa que as páginas podem usar. A página do Distopia recebe "programa"; as telas do próprio
// programa (colar o link, painel do dono, escolher a tela) recebem "local". Nenhuma delas mexe direto no computador.
const { contextBridge, ipcRenderer } = require('electron');

const versao = (process.argv.find((a) => a.startsWith('--distopia-versao=')) || '=').split('=')[1];
const pedir = (nome) => (...dados) => ipcRenderer.invoke(nome, ...dados);
const ouvir = (nome) => (fazer) => { ipcRenderer.on(nome, (_e, ...dados) => fazer(...dados)); };

if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('local', {
    versao,
    tela: pedir('tela'), aoTrocarTela: ouvir('tela'), usarLink: pedir('usar-link'), linkCopiado: pedir('link-copiado'), voltar: pedir('voltar'),
    escolherPasta: pedir('escolher-pasta'), tentarLigar: pedir('tentar-ligar'), soEntrar: pedir('so-entrar'),
    painel: pedir('painel-dados'), fazer: pedir('painel-fazer'), aoMudar: ouvir('mudou'),
    telas: pedir('telas-lista'), somDaTela: pedir('telas-som'), escolherTela: pedir('telas-escolher'),
  });
} else {
  contextBridge.exposeInMainWorld('programa', {
    versao,
    quemSou: pedir('quem-sou'),            // { dono, windows, teclaGlobal, somDoPc }
    painel: pedir('painel'),               // abre o painel do dono
    trocarLink: pedir('trocar-link'),
    proximaTela: pedir('proxima-tela'),    // avisa o que vai ser transmitido: 'reels' ou 'mesma'
    abrirReels: pedir('reels-abrir'), fecharReels: pedir('reels-fechar'),
    vigiarTecla: pedir('tecla'), aoApertarTecla: ouvir('tecla'), // aperte para falar com outro programa na frente
    frente: pedir('frente'), chamar: pedir('chamar'), naoLidas: pedir('nao-lidas'),
  });
}
