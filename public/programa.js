'use strict';
// O Distopia aberto pelo programa do PC (pasta "programa"), e o convite para baixar ele, para quem está no navegador.
// O programa entrega o objeto window.programa. No navegador e no celular ele não existe, e nada aqui muda.

const BAIXAR_PROGRAMA = 'https://github.com/Francisco-Gurski-Baigorra/distopia_bolastica/raw/main/Distopia-Bolastica.exe';
let doPrograma = {}; // { dono, windows, teclaGlobal, somDoPc }

document.documentElement.classList.toggle('no-programa', !!window.programa);
// o programa é para Windows: no celular, Mac e Linux o convite não aparece
document.documentElement.classList.toggle('pode-baixar', !window.programa && /Windows NT/.test(navigator.userAgent));
for (const a of document.querySelectorAll('.baixar-programa')) a.href = BAIXAR_PROGRAMA;

if (window.programa) {
  programa.quemSou().then((q) => {
    doPrograma = q;
    document.documentElement.classList.toggle('sou-dono', !!q.dono);
    document.documentElement.classList.toggle('tecla-global', !!q.teclaGlobal);
    acertarTeclaGlobal();
  }).catch(() => { /* segue como no navegador */ });
  $('#programa-versao').textContent = programa.versao;
  for (const id of ['#bt-painel-dono', '#bt-painel-dono2']) $(id).onclick = () => programa.painel();
  $('#bt-trocar-link').onclick = () => programa.trocarLink();

  // Aperte para falar com um jogo na frente: quem sente a tecla é o programa
  programa.aoApertarTecla((apertada) => {
    if (apertada && document.hasFocus() && ehDigitacao(document.activeElement)) return; // está escrevendo no chat
    if (pttApertado === apertada) return;
    pttApertado = apertada;
    aplicarMic();
    atualizarPainel();
  });
}

let teclaVigiada = null;
function acertarTeclaGlobal() {
  if (!doPrograma.teclaGlobal) return;
  const quer = canalVoz && pttLigado() ? teclaPtt() : null;
  if (quer === teclaVigiada) return;
  teclaVigiada = quer;
  programa.vigiarTecla(quer);
}

// O programa em si quase nunca muda. Quando muda, avisa quem está com o antigo (uma vez por dia)
function conferirPrograma(nova) {
  if (!window.programa || !nova || !maisNova(nova, programa.versao)) return;
  if (Date.now() - Number(guardar.get('programa-avisou') || 0) < 86400000) return;
  guardar.set('programa-avisou', String(Date.now()));
  aviso({ texto: 'Tem uma versão nova do programa do Distopia. Clique aqui para baixar.', icone: 'download', dur: 20000, acao: () => window.open(BAIXAR_PROGRAMA, '_blank') });
}
function maisNova(a, b) {
  const [x, y] = [a, b].map((v) => String(v).split('.').map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
