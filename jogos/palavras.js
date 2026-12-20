'use strict';
// BOLA DETETIVE (estilo Codenames) — dois times (verde e roxo). Cada time tem um espião-chefe que vê
// a cor de todas as cartas e dá pistas de UMA palavra + um número. Os agentes tentam
// achar as cartas do próprio time. Quem tocar no assassino perde na hora.

const LISTA = require('./palavras-lista');

const embaralhar = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const outro = (t) => (t === 'verde' ? 'roxo' : 'verde');
const semAcento = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const NOME_TIME = { verde: 'Verde', roxo: 'Roxo' };

function restantes(j, time) {
  return j.cartas.filter((c) => c.cor === time && !c.revelada).length;
}

function terminar(j, vencedor, motivo) {
  j.fase = 'fim';
  j.vencedor = vencedor;
  j.motivo = motivo;
  j.pista = null;
  j.ctx.aviso(`🏆 Time ${NOME_TIME[vencedor]} venceu o Bola Detetive!`);
}

function passarVez(j) {
  j.vez = outro(j.vez);
  j.pista = null;
  for (const c of j.cartas) c.marcas.clear();
}

function montarTabuleiro(j) {
  const palavras = embaralhar([...new Set(LISTA)]).slice(0, 25);
  const primeiro = Math.random() < 0.5 ? 'verde' : 'roxo';
  const cores = embaralhar([
    ...Array(9).fill(primeiro),
    ...Array(8).fill(outro(primeiro)),
    ...Array(7).fill('neutra'),
    'assassino',
  ]);
  j.cartas = palavras.map((palavra, i) => ({ palavra, cor: cores[i], revelada: false, marcas: new Set(), quem: null }));
  j.vez = primeiro;
  j.pista = null;
  j.vencedor = null;
  j.motivo = '';
  j.historico = [];
  j.fase = 'jogando';
}

function equipe(j, time) {
  const lista = [...j.jogadores].filter(([id, p]) => p.time === time && j.ctx.naSala(id));
  return { chefe: lista.find(([, p]) => p.chefe), agentes: lista.filter(([, p]) => !p.chefe) };
}

module.exports = {
  nome: 'Bola Detetive',

  criar(ctx) {
    return { ctx, fase: 'lobby', jogadores: new Map(), cartas: [], vez: null, pista: null, vencedor: null, motivo: '', historico: [] };
  },

  acao(j, id, acao, d) {
    const p = j.jogadores.get(id);
    const nome = j.ctx.nome(id);

    if (acao === 'time') {
      const time = d.time === 'verde' || d.time === 'roxo' ? d.time : null;
      let chefe = !!d.chefe && !!time;
      if (j.fase === 'jogando' && p && p.chefe) return j.ctx.avisar(id, 'O espião-chefe não pode trocar no meio da partida.');
      if (chefe && equipe(j, time).chefe && equipe(j, time).chefe[0] !== id) return j.ctx.avisar(id, 'Esse time já tem espião-chefe.');
      if (chefe && j.fase === 'jogando' && !(p && p.time === time)) chefe = false; // no meio do jogo só vira chefe do próprio time
      j.jogadores.set(id, { time, chefe });
    } else if (acao === 'comecar') {
      if (j.fase === 'jogando') return;
      for (const t of ['verde', 'roxo']) {
        const e = equipe(j, t);
        if (!e.chefe) return j.ctx.avisar(id, `O time ${NOME_TIME[t]} precisa de um espião-chefe.`);
        if (!e.agentes.length) return j.ctx.avisar(id, `O time ${NOME_TIME[t]} precisa de pelo menos um agente.`);
      }
      montarTabuleiro(j);
      j.ctx.aviso(`🕵️ Começou! O time ${NOME_TIME[j.vez]} começa.`);
    } else if (acao === 'pista') {
      if (j.fase !== 'jogando' || j.pista || !p || !p.chefe || p.time !== j.vez) return;
      const palavra = String(d.palavra || '').trim().toUpperCase().slice(0, 30);
      if (!palavra || /\s/.test(palavra)) return j.ctx.avisar(id, 'A pista tem que ser UMA palavra só.');
      const alvo = semAcento(palavra);
      if (j.cartas.some((c) => !c.revelada && semAcento(c.palavra) === alvo)) return j.ctx.avisar(id, 'A pista não pode ser uma palavra do tabuleiro.');
      const numero = Math.max(0, Math.min(9, parseInt(d.numero, 10) || 0));
      j.pista = { palavra, numero, chutes: numero === 0 ? 99 : numero + 1 };
      j.historico.unshift({ time: j.vez, palavra, numero });
      j.historico = j.historico.slice(0, 30);
    } else if (acao === 'marcar' || acao === 'revelar') {
      if (j.fase !== 'jogando' || !j.pista || !p || p.chefe || p.time !== j.vez) return;
      const c = j.cartas[d.i | 0];
      if (!c || c.revelada) return;
      if (acao === 'marcar') {
        if (c.marcas.has(id)) c.marcas.delete(id);
        else c.marcas.add(id);
      } else {
        c.revelada = true;
        c.quem = nome;
        c.marcas.clear();
        j.ctx.evento('palavras-revelou', { i: d.i | 0, cor: c.cor, quem: nome });
        if (c.cor === 'assassino') {
          terminar(j, outro(j.vez), `${nome} revelou o ASSASSINO 💀`);
        } else if (restantes(j, 'verde') === 0) {
          terminar(j, 'verde', 'Todas as palavras do time Verde foram encontradas');
        } else if (restantes(j, 'roxo') === 0) {
          terminar(j, 'roxo', 'Todas as palavras do time Roxo foram encontradas');
        } else if (c.cor === j.vez) {
          j.pista.chutes -= 1;
          if (j.pista.chutes <= 0) passarVez(j);
        } else {
          passarVez(j);
        }
      }
    } else if (acao === 'passar') {
      if (j.fase !== 'jogando' || !j.pista || !p || p.time !== j.vez) return;
      passarVez(j);
    } else if (acao === 'novo') {
      if (j.fase !== 'fim') return;
      j.fase = 'lobby';
      j.cartas = [];
      j.vencedor = null;
    } else {
      return;
    }
    j.ctx.enviar();
  },

  sair(j, id) {
    j.jogadores.delete(id);
  },

  visao(j, id) {
    const eu = j.jogadores.get(id) || { time: null, chefe: false };
    const verTudo = eu.chefe || j.fase === 'fim';
    return {
      fase: j.fase,
      eu,
      jogadores: j.ctx.membros().map((m) => ({ id: m.id, nome: m.nome, ...(j.jogadores.get(m.id) || { time: null, chefe: false }) })),
      cartas: j.cartas.map((c) => ({
        palavra: c.palavra,
        revelada: c.revelada,
        cor: c.revelada || verTudo ? c.cor : null,
        marcas: [...c.marcas].map((m) => j.ctx.nome(m)),
        euMarquei: c.marcas.has(id),
        quem: c.quem,
      })),
      vez: j.vez,
      pista: j.pista,
      vencedor: j.vencedor,
      motivo: j.motivo,
      historico: j.historico,
      restantes: j.cartas.length ? { verde: restantes(j, 'verde'), roxo: restantes(j, 'roxo') } : null,
    };
  },
};
