'use strict';
// Cartas do baralho espanhol (usadas no Truco Gaúcho), desenhadas com HTML e ícones.

const NAIPE_ICONE = { espadas: 'espada', bastos: 'basto', ouros: 'ouro', copas: 'copa' };
const NAIPE_NOME = { espadas: 'espada', bastos: 'basto', ouros: 'ouro', copas: 'copa' };
// posições dos naipes no meio da carta (em %), como num baralho de verdade
const PIPS = {
  1: [[50, 50]],
  2: [[50, 24], [50, 76]],
  3: [[50, 20], [50, 50], [50, 80]],
  4: [[30, 24], [70, 24], [30, 76], [70, 76]],
  5: [[30, 22], [70, 22], [50, 50], [30, 78], [70, 78]],
  6: [[30, 20], [70, 20], [30, 50], [70, 50], [30, 80], [70, 80]],
  7: [[30, 18], [70, 18], [50, 34], [30, 52], [70, 52], [30, 82], [70, 82]],
};
const FIGURA = { 10: 'Sota', 11: 'Cavalo', 12: 'Rei' };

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

function cartaEspanhola(c, opcoes = {}) {
  const el = document.createElement('div');
  el.className = `carta naipe-${c.naipe}` + (opcoes.pequena ? ' pequena' : '') + (apelidoCarta(c) ? ' especial' : '');
  el.title = nomeCartaCompleto(c);
  const canto = (classe) => {
    const k = document.createElement('div');
    k.className = 'carta-canto ' + classe;
    const n = document.createElement('b');
    n.textContent = c.n;
    k.append(n, icone(NAIPE_ICONE[c.naipe]));
    return k;
  };
  el.append(canto('sup'), canto('inf'));
  const meio = document.createElement('div');
  meio.className = 'carta-meio';
  if (FIGURA[c.n]) {
    meio.classList.add('figura');
    const moldura = document.createElement('div');
    moldura.className = 'carta-figura';
    if (c.n === 12) moldura.append(icone('crown', 'carta-coroa'));
    moldura.append(icone(NAIPE_ICONE[c.naipe], 'carta-naipe-grande'));
    const nome = document.createElement('span');
    nome.className = 'carta-figura-nome';
    nome.textContent = FIGURA[c.n];
    moldura.append(nome);
    meio.append(moldura);
  } else {
    for (const [x, y] of PIPS[c.n]) {
      const p = icone(NAIPE_ICONE[c.naipe], c.n === 1 ? 'carta-pip grande' : 'carta-pip');
      p.style.left = x + '%';
      p.style.top = y + '%';
      meio.append(p);
    }
  }
  el.append(meio);
  const ap = apelidoCarta(c);
  if (ap && !opcoes.pequena) {
    const fita = document.createElement('span');
    fita.className = 'carta-fita';
    fita.textContent = ap;
    el.append(fita);
  }
  return el;
}

function versoCarta(pequena) {
  const el = document.createElement('div');
  el.className = 'carta verso' + (pequena ? ' pequena' : '');
  el.append(icone('cuia', 'carta-verso-ic'));
  return el;
}
