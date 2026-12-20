'use strict';
// Cartas do baralho espanhol (usadas no Truco Gaúcho).

const NAIPE_NOME = { espadas: 'espada', bastos: 'basto', ouros: 'ouro', copas: 'copa' };

function apelidoCarta(c) {
  if (c.n === 1 && c.naipe === 'espadas') return 'Espadão';
  if (c.n === 1 && c.naipe === 'bastos') return 'Bastião';
  if (c.n === 7 && c.naipe === 'espadas') return '7 de espada';
  if (c.n === 7 && c.naipe === 'ouros') return '7 de ouro';
  return '';
}

function nomeCartaCompleto(c) {
  const ap = apelidoCarta(c);
  if (ap === 'Espadão' || ap === 'Bastião') return ap;
  const n = { 1: 'Ás', 10: 'Sota', 11: 'Cavalo', 12: 'Rei' }[c.n] || String(c.n);
  return `${n} de ${NAIPE_NOME[c.naipe]}`;
}

// As cartas são as do baralho espanhol de verdade (imagens em /cartas, licença em /cartas/LICENCA.txt)
const NAIPES_CARTAS = ['ouros', 'copas', 'espadas', 'bastos'];
const NUMEROS_CARTAS = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];
const urlCarta = (c) => `/cartas/${c.naipe}-${c.n}.webp`;

function imagemCarta(url, texto) {
  const img = document.createElement('img');
  img.src = url;
  img.alt = texto;
  img.draggable = false;
  img.decoding = 'async';
  return img;
}

function cartaEspanhola(c, opcoes = {}) {
  const el = document.createElement('div');
  el.className = `carta naipe-${c.naipe}` + (opcoes.pequena ? ' pequena' : '');
  el.title = nomeCartaCompleto(c);
  el.append(imagemCarta(urlCarta(c), nomeCartaCompleto(c)));
  return el;
}

function versoCarta(pequena) {
  const el = document.createElement('div');
  el.className = 'carta verso' + (pequena ? ' pequena' : '');
  el.append(imagemCarta('/cartas/verso.webp', 'carta virada'));
  return el;
}

// carrega as 41 imagens de uma vez, para não piscar quando a carta aparece
let cartasCarregadas = false;
function preCarregarCartas() {
  if (cartasCarregadas) return;
  cartasCarregadas = true;
  for (const naipe of NAIPES_CARTAS) for (const n of NUMEROS_CARTAS) new Image().src = urlCarta({ n, naipe });
  new Image().src = '/cartas/verso.webp';
}
