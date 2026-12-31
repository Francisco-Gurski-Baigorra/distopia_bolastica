'use strict';
const $ = (s) => document.querySelector(s);
const dia = (t) => new Date(t).toLocaleDateString('pt-BR');
const quando = (t) => (t ? new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca');
const ESTADOS = { ligado: 'Ligado', 'por-fora': 'Ligado pela janela preta', ligando: 'Ligando...', erro: 'Com problema', desligado: 'Desligado' };
let mexendo = null; // a conta com o formulário aberto: { usuario, tipo: 'senha' ou 'apagar' }

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}
function botao(texto, fazer, classe) {
  const b = el('button', classe || '', texto);
  b.type = 'button';
  b.onclick = fazer;
  return b;
}

let d = null;
async function atualizar() {
  d = await local.painel().catch(() => d);
  if (!d) return;
  const s = d.servidor;
  $('#nome').textContent = s?.nome || 'Distopia Bolastica';
  $('#luz').className = 'luz ' + d.estado;
  $('#luz').textContent = ESTADOS[d.estado] + (s ? ` · ${s.online.length === 1 ? '1 pessoa' : s.online.length + ' pessoas'} online` : '');
  $('#reiniciar').disabled = d.estado === 'por-fora' || d.estado === 'ligando';
  const aviso = d.estado === 'por-fora' ? 'O servidor foi aberto pela janela preta (1-iniciar). Feche aquela janela e o programa assume na hora, com tudo deste painel funcionando.'
    : d.usandoReserva ? `Não achei a pasta ${d.pasta}, então estou usando a cópia guardada. Está tudo funcionando. Para usar uma versão nova, abra o Distopia-Bolastica.exe de dentro da pasta nova.` : '';
  $('#aviso').textContent = aviso;
  $('#aviso').hidden = !aviso;

  $('#link').textContent = d.link ? d.link.url : d.estado === 'ligado' || d.estado === 'por-fora' ? 'Criando o link, só um instante...' : 'O link aparece quando o servidor ligar';
  $('#link').classList.toggle('esperando', !d.link);
  $('#copiar').disabled = !d.link;
  $('#dica-link').textContent = d.link ? (d.link.avisos || []).filter((a) => !/Criar conta/.test(a)).join(' ') || '' : '';

  $('#secao-contas').hidden = !d.contas;
  if (d.contas && !document.activeElement?.closest?.('.conta form')) desenharContas(d.contas, new Set(s.online.map((u) => u.nome)));
  $('#cadastro').checked = !!s?.cadastro;
  $('#rotulo-windows').parentElement.hidden = !d.temWindows;
  $('#com-windows').checked = d.comWindows;
  $('#versoes').textContent = `Servidor ${d.versao || '?'} · Programa ${d.programa}`;
  desenharRegistro(d.registro);
}
function desenharContas(contas, online) {
  $('#titulo-contas').textContent = `Contas (${contas.length})`;
  const lista = $('#contas');
  lista.replaceChildren();
  if (!contas.length) lista.append(el('p', 'vazio', 'Ninguém criou conta ainda.'));
  for (const c of [...contas].sort((a, b) => online.has(b.usuario) - online.has(a.usuario) || a.usuario.localeCompare(b.usuario))) {
    const l = el('div', 'conta' + (online.has(c.usuario) ? ' online' : ''));
    const nome = el('b');
    nome.append(el('span', '', c.usuario));
    const abrir = (tipo) => () => { mexendo = mexendo?.usuario === c.usuario && mexendo.tipo === tipo ? null : { usuario: c.usuario, tipo }; desenharContas(contas, online); };
    l.append(nome, botao('Nova senha', abrir('senha')), botao('Apagar', abrir('apagar'), 'perigo'), el('small', '', `Criada em ${dia(c.criada)}. Entrou por último: ${quando(c.ultimoLogin)}`));
    if (mexendo?.usuario === c.usuario) l.append(mexendo.tipo === 'senha' ? formSenha(c.usuario) : formApagar(c.usuario));
    lista.append(l);
  }
}
function formSenha(usuario) {
  const f = el('form'), campo = el('input'), ok = el('button', '', 'Salvar');
  campo.type = 'text';
  campo.placeholder = 'Senha nova (pelo menos 4 letras ou números)';
  campo.autocomplete = 'off';
  f.append(campo, ok, botao('Cancelar', fecharForm));
  f.onsubmit = async (e) => {
    e.preventDefault();
    ok.disabled = true;
    const r = await local.fazer('nova-senha', { usuario, senha: campo.value });
    ok.disabled = false;
    if (r?.ok) return concluir(f, `Pronto. A senha de ${r.usuario} agora é: ${campo.value}`);
    f.querySelector('.erro')?.remove();
    f.append(el('p', 'erro', r?.erro || 'Não deu certo.'));
  };
  setTimeout(() => campo.focus(), 0);
  return f;
}
function formApagar(usuario) {
  const f = el('form');
  const ok = botao('Apagar', async () => { const r = await local.fazer('apagar', { usuario }); concluir(f, r?.usuario ? 'Conta apagada.' : 'Não achei essa conta.'); }, 'perigo');
  f.append(el('p', '', `Apagar a conta de ${usuario}? As mensagens dela continuam.`), ok, botao('Cancelar', fecharForm));
  setTimeout(() => ok.focus(), 0);
  return f;
}
function fecharForm() { mexendo = null; document.activeElement?.blur(); atualizar(); }
function concluir(f, texto) { mexendo = null; const p = el('p', '', texto); p.style.userSelect = 'text'; f.replaceChildren(p, botao('OK', fecharForm)); f.querySelector('button').focus(); }

function desenharRegistro(linhas) {
  const r = $('#registro'), noFim = r.scrollHeight - r.scrollTop - r.clientHeight < 40;
  r.textContent = linhas.join('\n');
  if (noFim) r.scrollTop = r.scrollHeight;
}
$('#caixa-registro').addEventListener('toggle', () => { $('#registro').scrollTop = $('#registro').scrollHeight; });
$('#copiar').onclick = async () => { await local.fazer('copiar'); $('#copiar').textContent = 'Copiado!'; setTimeout(() => ($('#copiar').textContent = 'Copiar'), 1600); };
$('#reiniciar').onclick = () => local.fazer('reiniciar');
$('#sair').onclick = () => local.fazer('sair');
$('#cadastro').onchange = async (e) => { await local.fazer('cadastro', { aberto: e.target.checked }); atualizar(); };
$('#com-windows').onchange = async (e) => { await local.fazer('com-windows', { ligar: e.target.checked }); atualizar(); };
for (const b of document.querySelectorAll('[data-abrir]')) b.onclick = () => local.fazer(b.dataset.abrir);
local.aoMudar(atualizar);
atualizar();
