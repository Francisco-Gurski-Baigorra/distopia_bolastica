'use strict';
// BOLA DETETIVE — dois times (Laranja e Azul). Cada time tem um detetive-chefe que vê o
// segredo de todas as 24 cartas e dá dicas de UMA palavra + um número. Os investigadores
// tentam achar as provas do próprio time. Cartas: provas de cada time, inocentes,
// 2 coringas (dão +1 chute) e 1 Bomba (quem revelar perde na hora).
// Cada vez tem tempo: acabou, passa para o outro time.

const LISTA = require('./palavras-lista');

const embaralhar = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const outro = (t) => (t === 'laranja' ? 'azul' : 'laranja');
const semAcento = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const NOME_TIME = { laranja: 'Laranja', azul: 'Azul' };
const TEMPOS = {
  rapido: { dica: 60, chute: 75, nome: 'Rápido' },
  normal: { dica: 90, chute: 120, nome: 'Normal' },
  calmo: { dica: 150, chute: 180, nome: 'Sem pressa' },
};

function limparTimer(j) {
  clearTimeout(j.timer);
  j.timer = null;
}

// começa a vez do time: primeiro o detetive-chefe tem um tempo para dar a dica
function iniciarVez(j) {
  limparTimer(j);
  const t = TEMPOS[j.modoTempo].dica * 1000;
  j.prazo = Date.now() + t;
  j.timer = setTimeout(() => {
    if (j.fase !== 'jogando' || j.pista) return;
    j.ctx.aviso(`O detetive-chefe do time ${NOME_TIME[j.vez]} não deu a dica a tempo!`, 'timer');
    passarVez(j);
    j.ctx.enviar();
  }, t);
}

// depois da dica, os investigadores têm um tempo para chutar
function iniciarChutes(j) {
  limparTimer(j);
  const t = TEMPOS[j.modoTempo].chute * 1000;
  j.prazo = Date.now() + t;
  j.timer = setTimeout(() => {
    if (j.fase !== 'jogando' || !j.pista) return;
    j.ctx.aviso(`Acabou o tempo do time ${NOME_TIME[j.vez]}!`, 'timer');
    passarVez(j);
    j.ctx.enviar();
  }, t);
}

function restantes(j, time) {
  return j.cartas.filter((c) => c.cor === time && !c.revelada).length;
}

function terminar(j, vencedor, motivo) {
  limparTimer(j);
  j.prazo = 0;
  j.fase = 'fim';
  j.vencedor = vencedor;
  j.motivo = motivo;
  j.pista = null;
  j.placarNoite[vencedor]++;
  j.ctx.aviso(`Time ${NOME_TIME[vencedor]} venceu o Bola Detetive!`, 'trophy');
  j.ctx.vitoria([...j.jogadores].filter(([id, p]) => p.time === vencedor && j.ctx.naSala(id)).map(([id]) => id));
  j.ctx.evento('palavras-fim', { vencedor });
}

function passarVez(j) {
  j.vez = outro(j.vez);
  j.pista = null;
  for (const c of j.cartas) c.marcas.clear();
  iniciarVez(j);
}

function montarTabuleiro(j) {
  const palavras = embaralhar([...new Set(LISTA)]).slice(0, 24);
  const primeiro = Math.random() < 0.5 ? 'laranja' : 'azul';
  const cores = embaralhar([
    ...Array(8).fill(primeiro),
    ...Array(7).fill(outro(primeiro)),
    ...Array(6).fill('inocente'),
    'coringa', 'coringa',
    'bomba',
  ]);
  j.cartas = palavras.map((palavra, i) => ({ palavra, cor: cores[i], revelada: false, marcas: new Set(), quem: null }));
  j.vez = primeiro;
  j.pista = null;
  j.vencedor = null;
  j.motivo = '';
  j.historico = [];
  j.fase = 'jogando';
  iniciarVez(j);
}

function equipe(j, time) {
  const lista = [...j.jogadores].filter(([id, p]) => p.time === time && j.ctx.naSala(id));
  return { chefe: lista.find(([, p]) => p.chefe), agentes: lista.filter(([, p]) => !p.chefe) };
}

module.exports = {
  nome: 'Bola Detetive',

  criar(ctx) {
    return { ctx, fase: 'lobby', jogadores: new Map(), cartas: [], vez: null, pista: null, vencedor: null, motivo: '',
      historico: [], modoTempo: 'normal', prazo: 0, timer: null, placarNoite: { laranja: 0, azul: 0 } };
  },

  acao(j, id, acao, d) {
    const p = j.jogadores.get(id);
    const nome = j.ctx.nome(id);

    if (acao === 'time') {
      const time = d.time === 'laranja' || d.time === 'azul' ? d.time : null;
      let chefe = !!d.chefe && !!time;
      if (j.fase === 'jogando' && p && p.chefe) return j.ctx.avisar(id, 'O detetive-chefe não pode trocar no meio da partida.');
      if (chefe && equipe(j, time).chefe && equipe(j, time).chefe[0] !== id) return j.ctx.avisar(id, 'Esse time já tem detetive-chefe.');
      if (chefe && j.fase === 'jogando' && !(p && p.time === time)) chefe = false; // no meio do jogo só vira chefe do próprio time
      j.jogadores.set(id, { time, chefe });
    } else if (acao === 'embaralhar') {
      if (j.fase === 'jogando') return;
      const ids = embaralhar(j.ctx.membros().map((m) => m.id));
      j.jogadores.clear();
      ids.forEach((mid, i) => {
        const time = i % 2 === 0 ? 'laranja' : 'azul';
        j.jogadores.set(mid, { time, chefe: i < 2 });
      });
      j.ctx.aviso(`${nome} sorteou os times!`, 'shuffle');
    } else if (acao === 'tempo') {
      if (j.fase === 'jogando' || !TEMPOS[d.modo]) return;
      j.modoTempo = d.modo;
    } else if (acao === 'comecar') {
      if (j.fase === 'jogando') return;
      for (const t of ['laranja', 'azul']) {
        const e = equipe(j, t);
        if (!e.chefe) return j.ctx.avisar(id, `O time ${NOME_TIME[t]} precisa de um detetive-chefe.`);
        if (!e.agentes.length) return j.ctx.avisar(id, `O time ${NOME_TIME[t]} precisa de pelo menos um investigador.`);
      }
      montarTabuleiro(j);
      j.ctx.aviso(`Começou! O time ${NOME_TIME[j.vez]} começa.`, 'detetive');
    } else if (acao === 'pista') {
      if (j.fase !== 'jogando' || j.pista || !p || !p.chefe || p.time !== j.vez) return;
      const palavra = String(d.palavra || '').trim().toUpperCase().slice(0, 30);
      if (!palavra || /\s/.test(palavra)) return j.ctx.avisar(id, 'A dica tem que ser UMA palavra só.');
      const alvo = semAcento(palavra);
      if (j.cartas.some((c) => !c.revelada && semAcento(c.palavra) === alvo)) return j.ctx.avisar(id, 'A dica não pode ser uma palavra do tabuleiro.');
      const numero = Math.max(0, Math.min(9, parseInt(d.numero, 10) || 0));
      j.pista = { palavra, numero, chutes: numero === 0 ? 99 : numero + 1 };
      j.historico.unshift({ time: j.vez, palavra, numero });
      j.historico = j.historico.slice(0, 30);
      iniciarChutes(j);
      j.ctx.evento('palavras-dica', { palavra, numero, time: j.vez });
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
        if (c.cor === 'bomba') {
          terminar(j, outro(j.vez), `${nome} explodiu a BOMBA`);
        } else if (c.cor === 'coringa') {
          j.pista.chutes += 1; // coringa: +1 chute e continua a vez
          j.ctx.aviso(`${nome} achou um CORINGA! +1 chute para o time ${NOME_TIME[j.vez]}`, 'star');
        } else if (restantes(j, 'laranja') === 0) {
          terminar(j, 'laranja', 'O time Laranja achou todas as provas');
        } else if (restantes(j, 'azul') === 0) {
          terminar(j, 'azul', 'O time Azul achou todas as provas');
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
      limparTimer(j);
      j.fase = 'lobby';
      j.cartas = [];
      j.vencedor = null;
      j.prazo = 0;
    } else {
      return;
    }
    j.ctx.enviar();
  },

  sair(j, id) {
    j.jogadores.delete(id);
  },

  participantes(j) {
    return [...j.jogadores].filter(([, p]) => p.time).map(([id]) => id);
  },

  destruir(j) {
    limparTimer(j);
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
      restantes: j.cartas.length ? { laranja: restantes(j, 'laranja'), azul: restantes(j, 'azul') } : null,
      prazo: j.fase === 'jogando' ? j.prazo : 0,
      modoTempo: j.modoTempo,
      tempos: TEMPOS,
      placarNoite: j.placarNoite,
    };
  },
};
