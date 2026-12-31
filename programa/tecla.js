'use strict';
// "Aperte para falar" com um jogo na frente. A página só sente o teclado quando está em foco, então quem olha é o
// programa: ele pergunta ao Windows, 60 vezes por segundo, se AQUELA tecla está apertada. Só ela, e só durante a call.
// (não usa "gancho" de teclado: nada do que é digitado passa por aqui, e a tecla continua funcionando no jogo)
let olhar = null, traduzir = null, tentou = false, relogio = null;

function funciona() {
  if (tentou) return !!olhar;
  tentou = true;
  if (process.platform !== 'win32') return false;
  try {
    const user32 = require('koffi').load('user32.dll');
    olhar = user32.func('short __stdcall GetAsyncKeyState(int tecla)');
    traduzir = user32.func('uint __stdcall MapVirtualKeyW(uint codigo, uint tipo)');
  } catch (e) { olhar = null; console.error('Tecla global:', e.message); }
  return !!olhar;
}

// Do nome que a página usa (a posição da tecla no teclado) para o número que o Windows entende, seja qual for o idioma do teclado
const LINHAS = { 0x02: 'Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace Tab', 0x10: 'KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Enter ControlLeft KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Backquote ShiftLeft Backslash KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight', 0x38: 'AltLeft Space CapsLock F1 F2 F3 F4 F5 F6 F7 F8 F9 F10', 0x56: 'IntlBackslash F11 F12', 0x73: 'IntlRo' };
const POSICAO = { ControlRight: 0xe01d, AltRight: 0xe038, Home: 0xe047, ArrowUp: 0xe048, PageUp: 0xe049, ArrowLeft: 0xe04b, ArrowRight: 0xe04d, End: 0xe04f, ArrowDown: 0xe050, PageDown: 0xe051, Insert: 0xe052, Delete: 0xe053 };
for (const [inicio, nomes] of Object.entries(LINHAS)) nomes.split(' ').forEach((n, i) => { POSICAO[n] = Number(inicio) + i; });
function numeroDa(codigo) {
  const num = /^Numpad(\d)$/.exec(codigo);
  if (num) return 0x60 + Number(num[1]);
  const mouse = { Mouse4: 0x05, Mouse5: 0x06 }[codigo];
  return mouse || (POSICAO[codigo] ? traduzir(POSICAO[codigo], 3) : 0);
}

function vigiar(codigo, aoMudar) {
  parar();
  if (!codigo || !funciona()) return false;
  const numero = numeroDa(String(codigo));
  if (!numero) return false;
  let antes = false;
  relogio = setInterval(() => {
    const apertada = olhar(numero) < 0;
    if (apertada !== antes) { antes = apertada; aoMudar(apertada); }
  }, 16);
  return true;
}
function parar() { clearInterval(relogio); relogio = null; }

module.exports = { funciona, vigiar, parar, numeroDa: (c) => (funciona() ? numeroDa(c) : 0) };
