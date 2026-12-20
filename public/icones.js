'use strict';
// Ícones (desenhos em public/icones.svg). Uso: icone('mic') devolve um <svg> pronto.
const SVG_NS = 'http://www.w3.org/2000/svg';
function icone(nome, classe) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'ic' + (classe ? ' ' + classe : ''));
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', '/icones.svg#i-' + nome);
  svg.append(use);
  return svg;
}
// Troca o ícone de um <svg class="ic"> que já existe
function trocarIcone(svgOuBotao, nome) {
  const svg = svgOuBotao.tagName && svgOuBotao.tagName.toLowerCase() === 'svg' ? svgOuBotao : svgOuBotao.querySelector('svg.ic');
  if (!svg) return;
  let use = svg.querySelector('use');
  if (!use) { use = document.createElementNS(SVG_NS, 'use'); svg.append(use); }
  use.setAttribute('href', '/icones.svg#i-' + nome);
}
// Botão com ícone e texto opcional
function botaoIcone(nome, texto, classe, titulo) {
  const b = document.createElement('button');
  b.type = 'button';
  if (classe) b.className = classe;
  if (titulo) b.title = titulo;
  b.append(icone(nome));
  if (texto) b.append(document.createTextNode(' ' + texto));
  return b;
}
