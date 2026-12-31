'use strict';
// A janela do link (2-abrir-para-amigos) anota aqui o endereço que está funcionando,
// e a janela do servidor (1-iniciar) mostra ele também.
// O arquivo fica na pasta temporária do computador, longe dos seus dados.
// Quando quem abriu foi o programa do PC, o link também vai direto para ele.

const fs = require('fs');
const os = require('os');
const path = require('path');

const ARQUIVO = path.join(os.tmpdir(), 'distopia-bolastica-link.json');
const VALE_POR = 3 * 60 * 1000; // a janela do link renova a anotação a cada minuto

function desenhar({ titulo, url, avisos = [] }) {
  const linha = '  ' + '='.repeat(68);
  return ['', linha, `   ${titulo}`, '', `      ${url}`, '', ...avisos.map((a) => `   ${a}`), linha, ''].join('\n');
}

const avisarPrograma = (link) => { try { process.parentPort?.postMessage({ link }); } catch { /* o programa já fechou */ } };

function anotar(link) {
  avisarPrograma(link);
  try { fs.writeFileSync(ARQUIVO, JSON.stringify({ ...link, pid: process.pid, quando: Date.now() })); } catch { /* só não repete na outra janela */ }
}

function apagar() {
  avisarPrograma(null);
  try { if (JSON.parse(fs.readFileSync(ARQUIVO, 'utf8')).pid === process.pid) fs.unlinkSync(ARQUIVO); } catch { /* já não existe */ }
}

function janelaAberta(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } // o 0 só pergunta, não fecha nada
}

// Chama "aoMudar" com cada link novo que aparecer, e "aoMudarFixo" quando o link .srv.us aparece ou some
// (a ponte de voz passa por ele)
function acompanhar(aoMudar, aoMudarFixo) {
  let ultimo = '', fixo = null;
  const ver = () => {
    let link = null;
    try { link = JSON.parse(fs.readFileSync(ARQUIVO, 'utf8')); } catch { /* nenhum link aberto */ }
    if (link && (Date.now() - link.quando > VALE_POR || !janelaAberta(link.pid))) link = null;
    const agora = (link && link.fixo) || null;
    if (agora !== fixo) { fixo = agora; aoMudarFixo(fixo); }
    if (link && link.url !== ultimo) aoMudar(link);
    ultimo = link ? link.url : '';
  };
  ver();
  setInterval(ver, 3000).unref();
}

module.exports = { desenhar, anotar, apagar, acompanhar };
