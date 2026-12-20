'use strict';
// FUT DOS BOLA (estilo Bobble League) — futebol por turnos com física.
// Em cada rodada todos miram os bonecos do próprio time ao mesmo tempo (sem ver a
// mira do adversário). Quando todos dão "pronto" (ou o tempo acaba), o servidor simula
// a jogada e manda a animação para todo mundo. Quem fizer 3 gols primeiro vence.

const L = 1000;           // comprimento do campo
const A = 600;            // largura do campo
const GOL_Y1 = 215;       // trave de cima
const GOL_Y2 = 385;       // trave de baixo
const FUNDO_GOL = 48;     // profundidade da rede
const R_PECA = 27;
const R_BOLA = 15;
const R_TRAVE = 7;
const FORCA_MAX = 15;     // velocidade máxima de um chute (unidades por passo)
const ATRITO = 0.982;
const TEMPO_JOGADA = 25000;
const META = 3;

const FORMACAO = {
  verde: [[140, 300], [330, 165], [330, 435]],
  roxo: [[860, 300], [670, 165], [670, 435]],
};
const TRAVES = [[0, GOL_Y1], [0, GOL_Y2], [L, GOL_Y1], [L, GOL_Y2]];
const NOME_TIME = { verde: 'Verde', roxo: 'Roxo' };

function posicionar(j) {
  j.pecas = [];
  for (const time of ['verde', 'roxo']) {
    FORMACAO[time].forEach(([x, y], i) => j.pecas.push({ id: time[0] + i, time, x, y, vx: 0, vy: 0, r: R_PECA, m: 1 }));
  }
  j.bola = { x: L / 2, y: A / 2, vx: 0, vy: 0, r: R_BOLA, m: 0.45 };
}

function membrosDoTime(j, time) {
  return [...j.times].filter(([id, t]) => t === time && j.ctx.naSala(id)).map(([id]) => id).sort();
}

function donoDaPeca(j, peca) {
  const m = membrosDoTime(j, peca.time);
  if (!m.length) return null;
  return m[Number(peca.id[1]) % m.length];
}

function jogadoresAtivos(j) {
  return [...membrosDoTime(j, 'verde'), ...membrosDoTime(j, 'roxo')];
}

// ---------- Física ----------
function colidir(a, b, fixoB) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = a.r + b.r;
  if (dist >= min || dist === 0) return false;
  const nx = dx / dist;
  const ny = dy / dist;
  const sobra = min - dist;
  if (fixoB) {
    a.x -= nx * sobra;
    a.y -= ny * sobra;
    const vn = a.vx * nx + a.vy * ny;
    if (vn > 0) {
      a.vx -= 1.8 * vn * nx;
      a.vy -= 1.8 * vn * ny;
    }
    return true;
  }
  const total = a.m + b.m;
  a.x -= nx * sobra * (b.m / total);
  a.y -= ny * sobra * (b.m / total);
  b.x += nx * sobra * (a.m / total);
  b.y += ny * sobra * (a.m / total);
  const vRel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (vRel >= 0) return true;
  const impulso = (-(1 + 0.88) * vRel) / (1 / a.m + 1 / b.m);
  a.vx -= (impulso / a.m) * nx;
  a.vy -= (impulso / a.m) * ny;
  b.vx += (impulso / b.m) * nx;
  b.vy += (impulso / b.m) * ny;
  return true;
}

function paredes(c, ehBola) {
  const naBoca = c.y > GOL_Y1 && c.y < GOL_Y2;
  if (c.y < c.r) { c.y = c.r; c.vy = Math.abs(c.vy) * 0.8; }
  if (c.y > A - c.r) { c.y = A - c.r; c.vy = -Math.abs(c.vy) * 0.8; }
  if (ehBola && naBoca) {
    // dentro da rede: paredes do fundo e dos lados do gol
    if (c.x < -FUNDO_GOL + c.r) { c.x = -FUNDO_GOL + c.r; c.vx = Math.abs(c.vx) * 0.08; }
    if (c.x > L + FUNDO_GOL - c.r) { c.x = L + FUNDO_GOL - c.r; c.vx = -Math.abs(c.vx) * 0.08; }
    if (c.x < 0 || c.x > L) {
      c.vx *= 0.97; // a rede segura a bola
      c.vy *= 0.97;
      if (c.y < GOL_Y1 + c.r) { c.y = GOL_Y1 + c.r; c.vy = Math.abs(c.vy) * 0.5; }
      if (c.y > GOL_Y2 - c.r) { c.y = GOL_Y2 - c.r; c.vy = -Math.abs(c.vy) * 0.5; }
    }
    return;
  }
  if (c.x < c.r) { c.x = c.r; c.vx = Math.abs(c.vx) * 0.8; }
  if (c.x > L - c.r) { c.x = L - c.r; c.vx = -Math.abs(c.vx) * 0.8; }
}

function simularJogada(j) {
  const corpos = [j.bola, ...j.pecas];
  const traves = TRAVES.map(([x, y]) => ({ x, y, r: R_TRAVE }));
  const quadros = [];
  let gol = null;
  let depoisDoGol = 0;
  const SUB = 3;
  for (let passo = 0; passo < 480; passo++) {
    for (let s = 0; s < SUB; s++) {
      for (const c of corpos) {
        c.x += c.vx / SUB;
        c.y += c.vy / SUB;
      }
      for (let a = 0; a < corpos.length; a++) {
        for (let b = a + 1; b < corpos.length; b++) colidir(corpos[a], corpos[b], false);
        for (const t of traves) colidir(corpos[a], t, true);
      }
      corpos.forEach((c, i) => paredes(c, i === 0));
    }
    for (const c of corpos) {
      c.vx *= ATRITO;
      c.vy *= ATRITO;
      if (Math.hypot(c.vx, c.vy) < 0.04) { c.vx = 0; c.vy = 0; }
    }
    if (!gol) {
      if (j.bola.x < -R_BOLA) gol = 'roxo';      // entrou no gol da esquerda (defendido pelo verde)
      else if (j.bola.x > L + R_BOLA) gol = 'verde';
    } else {
      depoisDoGol++;
    }
    if (passo % 2 === 0) {
      const q = [];
      for (const c of corpos) q.push(Math.round(c.x * 10) / 10, Math.round(c.y * 10) / 10);
      quadros.push(q);
    }
    const parado = corpos.every((c) => c.vx === 0 && c.vy === 0);
    if ((parado && passo > 5) || depoisDoGol > 50) break;
  }
  for (const c of corpos) { c.vx = 0; c.vy = 0; }
  return { quadros, gol };
}

// ---------- Rodadas ----------
function limparTimer(j) {
  clearTimeout(j.timer);
  j.timer = null;
}

function novaRodada(j) {
  limparTimer(j);
  j.fase = 'mirando';
  j.rodada++;
  j.jogadas.clear();
  j.prontos.clear();
  j.fimMira = Date.now() + TEMPO_JOGADA;
  j.timer = setTimeout(() => simular(j), TEMPO_JOGADA);
}

function simular(j) {
  if (j.fase !== 'mirando') return;
  limparTimer(j);
  for (const p of j.pecas) {
    const jog = j.jogadas.get(p.id);
    if (jog) {
      p.vx = jog.dx * FORCA_MAX;
      p.vy = jog.dy * FORCA_MAX;
    }
  }
  const mostrar = [...j.jogadas].map(([peca, v]) => ({ peca, dx: v.dx, dy: v.dy }));
  const { quadros, gol } = simularJogada(j);
  j.fase = 'animando';
  j.ultimoGol = gol;
  j.ctx.evento('bola-sim', { quadros, gol, jogadas: mostrar, rodada: j.rodada });
  j.ctx.enviar();
  const duracao = (quadros.length * 1000) / 30 + 900;
  j.timer = setTimeout(() => depoisDaJogada(j, gol), duracao + (gol ? 1800 : 0));
}

function depoisDaJogada(j, gol) {
  if (j.fase !== 'animando') return;
  if (gol) {
    j.placar[gol]++;
    if (j.placar[gol] >= META) {
      j.fase = 'fim';
      j.vencedor = gol;
      j.ctx.aviso(`🏆 Time ${NOME_TIME[gol]} venceu o Fut dos Bola por ${j.placar.verde} x ${j.placar.roxo}!`);
      j.ctx.enviar();
      return;
    }
    posicionar(j);
  }
  novaRodada(j);
  j.ctx.enviar();
}

module.exports = {
  nome: 'Fut dos Bola',

  criar(ctx) {
    const j = { ctx, fase: 'lobby', times: new Map(), placar: { verde: 0, roxo: 0 }, pecas: [], bola: null,
      jogadas: new Map(), prontos: new Set(), fimMira: 0, timer: null, vencedor: null, rodada: 0, ultimoGol: null };
    posicionar(j);
    return j;
  },

  acao(j, id, acao, d) {
    if (acao === 'time') {
      const time = d.time === 'verde' || d.time === 'roxo' ? d.time : null;
      if (j.fase !== 'lobby' && j.fase !== 'fim' && j.times.get(id) && time !== j.times.get(id)) {
        return j.ctx.avisar(id, 'Não dá para trocar de time no meio da partida.');
      }
      if (time) j.times.set(id, time);
      else j.times.delete(id);
    } else if (acao === 'comecar') {
      if (j.fase !== 'lobby' && j.fase !== 'fim') return;
      if (!membrosDoTime(j, 'verde').length || !membrosDoTime(j, 'roxo').length) {
        return j.ctx.avisar(id, 'Cada time precisa de pelo menos uma pessoa.');
      }
      j.placar = { verde: 0, roxo: 0 };
      j.vencedor = null;
      j.rodada = 0;
      posicionar(j);
      novaRodada(j);
      j.ctx.aviso('⚽ Começou o Fut dos Bola! Primeiro a fazer 3 gols vence.');
    } else if (acao === 'mirar') {
      if (j.fase !== 'mirando') return;
      const peca = j.pecas.find((p) => p.id === d.peca);
      if (!peca || donoDaPeca(j, peca) !== id) return;
      let dx = Number(d.dx) || 0;
      let dy = Number(d.dy) || 0;
      const tam = Math.hypot(dx, dy);
      if (tam > 1) { dx /= tam; dy /= tam; }
      if (tam < 0.04) j.jogadas.delete(peca.id);
      else j.jogadas.set(peca.id, { dx, dy });
      j.prontos.delete(id);
    } else if (acao === 'pronto') {
      if (j.fase !== 'mirando' || !jogadoresAtivos(j).includes(id)) return;
      if (j.prontos.has(id)) j.prontos.delete(id);
      else j.prontos.add(id);
      if (jogadoresAtivos(j).every((p) => j.prontos.has(p))) return simular(j);
    } else {
      return;
    }
    j.ctx.enviar();
  },

  sair(j, id) {
    j.prontos.delete(id);
    if (j.fase === 'mirando' && jogadoresAtivos(j).length && jogadoresAtivos(j).every((p) => j.prontos.has(p))) simular(j);
  },

  destruir(j) {
    limparTimer(j);
  },

  visao(j, id) {
    const meuTime = j.times.get(id) || null;
    return {
      fase: j.fase,
      meuTime,
      campo: { L, A, GOL_Y1, GOL_Y2, FUNDO_GOL, R_PECA, R_BOLA, R_TRAVE },
      jogadores: j.ctx.membros().map((m) => ({ id: m.id, nome: m.nome, time: j.times.get(m.id) || null, pronto: j.prontos.has(m.id) })),
      pecas: j.pecas.map((p) => {
        const dono = donoDaPeca(j, p);
        return { id: p.id, time: p.time, x: p.x, y: p.y, dono, donoNome: dono ? j.ctx.nome(dono) : null };
      }),
      bola: { x: j.bola.x, y: j.bola.y },
      // só mostra a mira do próprio time
      jogadas: [...j.jogadas].filter(([peca]) => meuTime && peca[0] === meuTime[0]).map(([peca, v]) => ({ peca, dx: v.dx, dy: v.dy })),
      placar: j.placar,
      meta: META,
      fimMira: j.fimMira,
      rodada: j.rodada,
      vencedor: j.vencedor,
      ultimoGol: j.ultimoGol,
    };
  },
};
