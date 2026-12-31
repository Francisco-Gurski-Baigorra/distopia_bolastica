'use strict';
const $ = (s) => document.querySelector(s);
const dizer = (el, texto) => { el.textContent = texto; el.hidden = !texto; };

const ERROS = {
  'sem-pasta': { titulo: 'Não achei a pasta do servidor', texto: 'Ela mudou de lugar ou foi apagada? Suas contas e mensagens estão guardadas em outro canto e não se perderam. Escolha onde a pasta está agora (é a que tem o arquivo 1-iniciar).', botao: 'Escolher a pasta', pasta: true },
  porta: { titulo: 'Outro programa está no lugar do servidor', texto: 'A porta que o Distopia usa está ocupada. Feche o outro programa, ou reinicie o computador, e tente de novo.', botao: 'Tentar de novo' },
  caindo: { titulo: 'O servidor não conseguiu ficar ligado', texto: 'Tente de novo. Se continuar, mande um print desta tela para quem cuida do sistema.', botao: 'Tentar de novo', registro: true },
  demorou: { titulo: 'O servidor está demorando para ligar', texto: 'Tente de novo. Se continuar, reinicie o computador.', botao: 'Tentar de novo', registro: true },
  pagina: { titulo: 'A tela travou várias vezes', texto: 'Pode ser a placa de vídeo. Tente abrir de novo; se continuar, reinicie o computador.', botao: 'Abrir de novo', voltar: true },
};

let agora = null;
function mostrar(t) {
  if (!t) return;
  agora = t;
  for (const s of document.querySelectorAll('[data-tela]')) s.hidden = s.dataset.tela !== t.tela;
  if (t.tela === 'link') {
    $('#link-texto').textContent = t.trocar ? 'Cole o link novo que o dono do servidor mandou.' : 'Cole o link que o dono do servidor te mandou. É só na primeira vez.';
    const campo = $('#campo-link');
    campo.value = '';
    // o link que o dono mandou já está copiado? Ele aparece preenchido
    local.linkCopiado().then((l) => { if (l && l !== t.link && !campo.value) { campo.value = l; if (document.activeElement === campo) campo.select(); } }).catch(() => {});
    $('#bt-desistir').hidden = !t.trocar;
    $('#sou-dono').hidden = !t.temDados || !!t.trocar;
    dizer($('#erro-link'), '');
    campo.focus();
  }
  if (t.tela === 'erro') {
    const e = ERROS[t.erro] || ERROS.demorou;
    $('#erro-titulo').textContent = e.titulo;
    $('#erro-texto').textContent = e.texto;
    dizer($('#erro-caminho'), e.pasta && t.pasta ? 'Antes ela ficava em: ' + t.pasta : '');
    dizer($('#erro-registro'), e.registro ? (t.registro || []).join('\n') : '');
    $('#bt-resolver').textContent = e.botao;
    $('#bt-so-entrar').hidden = !e.pasta;
    dizer($('#erro-pasta2'), '');
  }
}

const RESPOSTAS = {
  invalido: 'Isso não parece um link. Ele começa com https:// e termina com .srv.us',
  outro: 'Esse endereço abre, mas não é o Distopia. Confira se copiou o link certo.',
  fora: 'Não consegui chegar nesse endereço. O Distopia precisa estar aberto no computador do dono. Confira o link e tente de novo.',
};
$('#form-link').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const campo = $('#campo-link'), bt = $('#bt-entrar');
  if (!campo.value.trim()) return campo.focus();
  dizer($('#erro-link'), '');
  bt.disabled = campo.disabled = true;
  bt.textContent = 'Entrando...';
  const r = await local.usarLink(campo.value).catch(() => 'fora');
  if (r === 'sim') return;
  bt.disabled = campo.disabled = false;
  bt.textContent = 'Entrar';
  dizer($('#erro-link'), RESPOSTAS[r] || RESPOSTAS.fora);
  campo.focus();
});

async function escolherPasta(erro) {
  dizer(erro, '');
  if (await local.escolherPasta() === 'nao-e') dizer(erro, 'Essa não é a pasta do servidor. É a que tem os arquivos 1-iniciar e server.js.');
}
$('#bt-sou-dono').onclick = () => escolherPasta($('#erro-pasta'));
$('#bt-desistir').onclick = () => local.voltar();
$('#bt-trocar').onclick = () => mostrar({ ...agora, tela: 'link', trocar: true });
$('#bt-so-entrar').onclick = () => local.soEntrar();
$('#bt-resolver').onclick = () => {
  const e = ERROS[agora.erro] || {};
  if (e.pasta) return escolherPasta($('#erro-pasta2'));
  if (e.voltar) return local.voltar();
  local.tentarLigar();
};

local.aoTrocarTela(mostrar);
local.tela().then(mostrar);
