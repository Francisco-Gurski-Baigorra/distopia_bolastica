'use strict';
const $ = (s) => document.querySelector(s);
const listas = { telas: null, janelas: null }; // null = ainda procurando
let aba = 'telas', escolhida = null, temSom = false;

function desenhar() {
  const lista = $('#lista'), mostrar = listas[aba];
  lista.className = aba;
  for (const b of document.querySelectorAll('[data-aba]')) b.setAttribute('aria-selected', b.dataset.aba === aba);
  const antes = new Map([...lista.querySelectorAll('.fonte')].map((el) => [el.dataset.id, el]));
  const novos = (mostrar || []).map((t) => {
    const el = antes.get(t.id) || criar(t);
    el.setAttribute('aria-selected', t.id === escolhida);
    if (t.foto) el.querySelector('.foto').style.backgroundImage = `url("${t.foto}")`;
    el.querySelector('.nome span').textContent = el.title = t.nome;
    return el;
  });
  if (!novos.length) {
    const p = document.createElement('p');
    p.id = 'vazio';
    p.className = 'fraco';
    p.textContent = !mostrar ? 'Procurando...' : aba === 'telas' ? 'Não achei nenhuma tela.' : 'Nenhuma janela aberta. As minimizadas não aparecem.';
    novos.push(p);
  }
  const foco = document.activeElement?.dataset?.id;
  lista.replaceChildren(...novos);
  if (foco) novos.find((el) => el.dataset.id === foco)?.focus(); // (as fotos novas não tiram o teclado do lugar)
  $('#transmitir').disabled = !existe(escolhida);
}
const existe = (id) => [...(listas.telas || []), ...(listas.janelas || [])].some((t) => t.id === id);
function criar(t) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'fonte';
  el.dataset.id = t.id;
  el.setAttribute('role', 'option');
  const foto = document.createElement('div'), nome = document.createElement('div');
  foto.className = 'foto';
  nome.className = 'nome';
  if (t.icone) { const i = document.createElement('img'); i.src = t.icone; i.alt = ''; nome.append(i); }
  nome.append(document.createElement('span'));
  el.append(foto, nome);
  el.onclick = () => { escolhida = t.id; desenhar(); };
  el.ondblclick = transmitir;
  return el;
}
function transmitir() {
  if (existe(escolhida)) local.escolherTela(escolhida, temSom ? $('#som').checked : null);
}
function trocarAba(qual) {
  aba = qual;
  if (escolhida && !listas[aba]?.some((t) => t.id === escolhida)) escolhida = null; // o que está marcado é sempre o que dá para ver
  if (!escolhida && listas[aba]?.length === 1 && aba === 'telas') escolhida = listas[aba][0].id;
  desenhar();
}
for (const b of document.querySelectorAll('[data-aba]')) b.onclick = () => trocarAba(b.dataset.aba);
$('#transmitir').onclick = transmitir;
$('#cancelar').onclick = () => window.close();
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') window.close();
  if (e.key === 'Enter' && document.activeElement?.className !== 'fonte' && document.activeElement?.id !== 'cancelar') { e.preventDefault(); transmitir(); }
});

async function buscar(tipo) {
  const primeira = !listas[tipo];
  try { listas[tipo] = await local.telas(tipo); } catch { listas[tipo] ||= []; }
  if (primeira && tipo === 'telas' && listas.telas.length === 1 && !escolhida) escolhida = listas.telas[0].id; // um monitor só: já vem marcado
  if (tipo === aba) desenhar();
  if (primeira && tipo === 'telas' && !$('#transmitir').disabled) $('#transmitir').focus();
}
// as fotos se renovam sozinhas, só as da aba que está aberta
(async () => {
  local.somDaTela().then((som) => {
    temSom = som !== null;
    $('#rotulo-som').hidden = !temSom;
    $('#sem-som').hidden = temSom;
    $('#som').checked = !!som;
  });
  await buscar('telas'); // primeiro as telas, que são rápidas
  await buscar('janelas');
  for (;;) { await new Promise((r) => setTimeout(r, 3000)); await buscar(aba); }
})();
