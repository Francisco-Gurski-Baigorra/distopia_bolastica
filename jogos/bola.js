'use strict';
// FUT DOS BOLA — futebol por turnos com física.
// Em cada rodada todos miram os bonecos do próprio time ao mesmo tempo (sem ver a
// mira do adversário). Dá para usar SUPER CHUTE (mais forte) ou MURALHA (o boneco
// vira uma parede que não se mexe na rodada), com usos limitados por partida.
// Quando todos dão "pronto" (ou o tempo acaba), o servidor simula a jogada e manda
// a animação para todo mundo.

const L = 1000;           // comprimento do campo
const A = 600;            // largura do campo
const GOL_Y1 = 215;       // trave de cima
const GOL_Y2 = 385;       // trave de baixo
const FUNDO_GOL = 48;     // profundidade da rede
const R_PECA = 27;
const R_BOLA = 15;
const R_TRAVE = 7;
const FORCA_MAX = 15;     // velocidade máxima de um chute normal (unidades por passo)
const SUPER = 1.55;       // multiplicador do super chute
const ATRITO = 0.982;
const USOS = { super: 3, muralha: 3 };
const TEMPOS = [15, 25, 35];
const METAS = [3, 5];

const FORMACAO = {
  laranja: [[140, 300], [330, 165], [330, 435]],
  azul: [[860, 300], [670, 165], [670, 435]],
};
const TRAVES = [[0, GOL_Y1], [0, GOL_Y2], [L, GOL_Y1], [L, GOL_Y2]];
const NOME_TIME = { laranja: 'Laranja', azul: 'Azul' };

function posicionar(j) {
  j.pecas = [];
  for (const time of ['laranja', 'azul']) {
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
  return [...membrosDoTime(j, 'laranja'), ...membrosDoTime(j, 'azul')];
}
function usosPendentes(j, time, tipo) {
  if (tipo === 'muralha') return j.pecas.filter((p) => p.time === time && j.muralhas.has(p.id)).length;
  return [...j.jogadas].filter(([peca, v]) => peca[0] === time[0] && v.tipo === 'super').length;
}

// ---------- Física ----------
function colidir(a, b, fixoB) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = a.r + b.r;
  if (dist >= min || dist === 0) return 0;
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
    return Math.abs(vn);
  }
  const total = a.m + b.m;
  a.x -= nx * sobra * (b.m / total);
  a.y -= ny * sobra * (b.m / total);
  b.x += nx * sobra * (a.m / total);
  b.y += ny * sobra * (a.m / total);
  const vRel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (vRel >= 0) return 0;
  const impulso = (-(1 + 0.88) * vRel) / (1 / a.m + 1 / b.m);
  a.vx -= (impulso / a.m) * nx;
  a.vy -= (impulso / a.m) * ny;
  b.vx += (impulso / b.m) * nx;
  b.vy += (impulso / b.m) * ny;
  return Math.abs(vRel);
}

function paredes(c, ehBola) {
  let batida = 0;
  const naBoca = c.y > GOL_Y1 && c.y < GOL_Y2;
  if (c.y < c.r) { batida = Math.abs(c.vy); c.y = c.r; c.vy = Math.abs(c.vy) * 0.8; }
  if (c.y > A - c.r) { batida = Math.abs(c.vy); c.y = A - c.r; c.vy = -Math.abs(c.vy) * 0.8; }
  if (ehBola && naBoca) {
    if (c.x < -FUNDO_GOL + c.r) { c.x = -FUNDO_GOL + c.r; c.vx = Math.abs(c.vx) * 0.08; }
    if (c.x > L + FUNDO_GOL - c.r) { c.x = L + FUNDO_GOL - c.r; c.vx = -Math.abs(c.vx) * 0.08; }
    if (c.x < 0 || c.x > L) {
      c.vx *= 0.97; // a rede segura a bola
      c.vy *= 0.97;
      if (c.y < GOL_Y1 + c.r) { c.y = GOL_Y1 + c.r; c.vy = Math.abs(c.vy) * 0.5; }
      if (c.y > GOL_Y2 - c.r) { c.y = GOL_Y2 - c.r; c.vy = -Math.abs(c.vy) * 0.5; }
    }
    return batida;
  }
  if (c.x < c.r) { batida = Math.max(batida, Math.abs(c.vx)); c.x = c.r; c.vx = Math.abs(c.vx) * 0.8; }
  if (c.x > L - c.r) { batida = Math.max(batida, Math.abs(c.vx)); c.x = L - c.r; c.vx = -Math.abs(c.vx) * 0.8; }
  return batida;
}

function simularJogada(j) {
  const corpos = [j.bola, ...j.pecas];
  const fixos = new Set(j.pecas.filter((p) => j.muralhas.has(p.id)));
  const traves = TRAVES.map(([x, y]) => ({ x, y, r: R_TRAVE }));
  const quadros = [];
  const impactos = [];
  let gol = null;
  let depoisDoGol = 0;
  const SUB = 3;
  for (let passo = 0; passo < 480; passo++) {
    let impactoBola = 0;
    for (let s = 0; s < SUB; s++) {
      for (const c of corpos) {
        if (fixos.has(c)) { c.vx = 0; c.vy = 0; continue; }
        c.x += c.vx / SUB;
        c.y += c.vy / SUB;
      }
      for (let a = 0; a < corpos.length; a++) {
        for (let b = a + 1; b < corpos.length; b++) {
          const ca = corpos[a];
          const cb = corpos[b];
          let v;
          if (fixos.has(cb) && !fixos.has(ca)) v = colidir(ca, cb, true);
          else if (fixos.has(ca) && !fixos.has(cb)) v = colidir(cb, ca, true);
          else if (fixos.has(ca) && fixos.has(cb)) v = 0;
          else v = colidir(ca, cb, false);
          if (a === 0) impactoBola = Math.max(impactoBola, v);
        }
        if (!fixos.has(corpos[a])) {
          for (const t of traves) {
            const v = colidir(corpos[a], t, true);
            if (a === 0) impactoBola = Math.max(impactoBola, v);
          }
        }
      }
      corpos.forEach((c, i) => {
        const v = paredes(c, i === 0);
        if (i === 0) impactoBola = Math.max(impactoBola, v);
      });
    }
    for (const c of corpos) {
      c.vx *= ATRITO;
      c.vy *= ATRITO;
      if (Math.hypot(c.vx, c.vy) < 0.04) { c.vx = 0; c.vy = 0; }
    }
    if (!gol) {
      if (j.bola.x < -R_BOLA) gol = 'azul';      // entrou no gol da esquerda (defendido pelo laranja)
      else if (j.bola.x > L + R_BOLA) gol = 'laranja';
    } else {
      depoisDoGol++;
    }
    if (impactoBola > 1.2) impactos.push([Math.floor(passo / 2), Math.min(1, impactoBola / 14)]);
    if (passo % 2 === 0) {
      const q = [];
      for (const c of corpos) q.push(Math.round(c.x * 10) / 10, Math.round(c.y * 10) / 10);
      quadros.push(q);
    }
    const parado = corpos.every((c) => c.vx === 0 && c.vy === 0);
    if ((parado && passo > 5) || depoisDoGol > 50) break;
  }
  for (const c of corpos) { c.vx = 0; c.vy = 0; }
  return { quadros, gol, impactos };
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
  j.muralhas.clear();
  j.prontos.clear();
  j.fimMira = Date.now() + j.tempoMira * 1000;
  j.timer = setTimeout(() => simular(j), j.tempoMira * 1000);
}

function simular(j) {
  if (j.fase !== 'mirando') return;
  limparTimer(j);
  for (const time of ['laranja', 'azul']) {
    j.usos[time].super -= usosPendentes(j, time, 'super');
    j.usos[time].muralha -= usosPendentes(j, time, 'muralha');
  }
  for (const p of j.pecas) {
    const jog = j.jogadas.get(p.id);
    if (jog && !j.muralhas.has(p.id)) {
      const f = FORCA_MAX * (jog.tipo === 'super' ? SUPER : 1);
      p.vx = jog.dx * f;
      p.vy = jog.dy * f;
    }
  }
  const mostrar = [...j.jogadas].filter(([peca]) => !j.muralhas.has(peca)).map(([peca, v]) => ({ peca, dx: v.dx, dy: v.dy, tipo: v.tipo }));
  const muralhas = [...j.muralhas];
  const { quadros, gol, impactos } = simularJogada(j);
  j.fase = 'animando';
  j.ultimoGol = gol;
  j.ctx.evento('bola-sim', { quadros, gol, jogadas: mostrar, muralhas, impactos, rodada: j.rodada });
  j.ctx.enviar();
  const duracao = (quadros.length * 1000) / 30 + 900;
  const replay = gol ? Math.min(quadros.length, 90) * (1000 / 30) * 2 + 900 : 0;
  j.timer = setTimeout(() => depoisDaJogada(j, gol), duracao + (gol ? 1800 + replay : 0));
}

function depoisDaJogada(j, gol) {
  if (j.fase !== 'animando') return;
  j.muralhas.clear();
  if (gol) {
    j.placar[gol]++;
    if (j.placar[gol] >= j.meta) {
      j.fase = 'fim';
      j.vencedor = gol;
      j.ctx.aviso(`Time ${NOME_TIME[gol]} venceu o Fut dos Bola por ${j.placar.laranja} x ${j.placar.azul}!`, 'trophy');
      j.ctx.vitoria(membrosDoTime(j, gol));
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
    const j = { ctx, fase: 'lobby', times: new Map(), placar: { laranja: 0, azul: 0 }, pecas: [], bola: null,
      jogadas: new Map(), muralhas: new Set(), prontos: new Set(), fimMira: 0, timer: null, vencedor: null,
      rodada: 0, ultimoGol: null, meta: 3, tempoMira: 25,
      usos: { laranja: { ...USOS }, azul: { ...USOS } } };
    posicionar(j);
    return j;
  },

  acao(j, id, acao, d) {
    const nome = j.ctx.nome(id);
    if (acao === 'time') {
      const time = d.time === 'laranja' || d.time === 'azul' ? d.time : null;
      if (j.fase !== 'lobby' && j.fase !== 'fim' && j.times.get(id) && time !== j.times.get(id)) {
        return j.ctx.avisar(id, 'Não dá para trocar de time no meio da partida.');
      }
      if (time) j.times.set(id, time);
      else j.times.delete(id);
    } else if (acao === 'embaralhar') {
      if (j.fase !== 'lobby' && j.fase !== 'fim') return;
      const ids = j.ctx.membros().map((m) => m.id).sort(() => Math.random() - 0.5);
      j.times.clear();
      ids.forEach((mid, i) => j.times.set(mid, i % 2 === 0 ? 'laranja' : 'azul'));
      j.ctx.aviso(`${nome} sorteou os times!`, 'shuffle');
    } else if (acao === 'opcoes') {
      if (j.fase !== 'lobby' && j.fase !== 'fim') return;
      if (METAS.includes(Number(d.meta))) j.meta = Number(d.meta);
      if (TEMPOS.includes(Number(d.tempo))) j.tempoMira = Number(d.tempo);
    } else if (acao === 'comecar') {
      if (j.fase !== 'lobby' && j.fase !== 'fim') return;
      if (!membrosDoTime(j, 'laranja').length || !membrosDoTime(j, 'azul').length) {
        return j.ctx.avisar(id, 'Cada time precisa de pelo menos uma pessoa.');
      }
      j.placar = { laranja: 0, azul: 0 };
      j.usos = { laranja: { ...USOS }, azul: { ...USOS } };
      j.vencedor = null;
      j.rodada = 0;
      posicionar(j);
      novaRodada(j);
      j.ctx.aviso(`Começou o Fut dos Bola! Primeiro a fazer ${j.meta} gols vence.`, 'bola');
      j.ctx.evento('bola-inicio', {});
    } else if (acao === 'mirar') {
      if (j.fase !== 'mirando') return;
      const peca = j.pecas.find((p) => p.id === d.peca);
      if (!peca || donoDaPeca(j, peca) !== id || j.muralhas.has(peca.id)) return;
      let dx = Number(d.dx) || 0;
      let dy = Number(d.dy) || 0;
      const tam = Math.hypot(dx, dy);
      if (tam > 1) { dx /= tam; dy /= tam; }
      let tipo = d.tipo === 'super' ? 'super' : 'normal';
      if (tipo === 'super') {
        const atual = j.jogadas.get(peca.id);
        const jaContava = atual && atual.tipo === 'super' ? 1 : 0;
        if (usosPendentes(j, peca.time, 'super') - jaContava >= j.usos[peca.time].super) {
          tipo = 'normal';
          j.ctx.avisar(id, 'Seu time não tem mais super chutes.', 'zap');
        }
      }
      if (tam < 0.04) j.jogadas.delete(peca.id);
      else j.jogadas.set(peca.id, { dx, dy, tipo });
      j.prontos.delete(id);
    } else if (acao === 'muralha') {
      if (j.fase !== 'mirando') return;
      const peca = j.pecas.find((p) => p.id === d.peca);
      if (!peca || donoDaPeca(j, peca) !== id) return;
      if (j.muralhas.has(peca.id)) {
        j.muralhas.delete(peca.id);
      } else {
        if (usosPendentes(j, peca.time, 'muralha') >= j.usos[peca.time].muralha) return j.ctx.avisar(id, 'Seu time não tem mais muralhas.', 'shield');
        j.muralhas.add(peca.id);
        j.jogadas.delete(peca.id);
      }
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

  participantes(j) {
    return jogadoresAtivos(j);
  },

  destruir(j) {
    limparTimer(j);
  },

  visao(j, id) {
    const meuTime = j.times.get(id) || null;
    const visivel = (peca) => meuTime && peca[0] === meuTime[0];
    return {
      fase: j.fase,
      meuTime,
      campo: { L, A, GOL_Y1, GOL_Y2, FUNDO_GOL, R_PECA, R_BOLA, R_TRAVE },
      fisica: { ATRITO, FORCA_MAX, SUPER },
      jogadores: j.ctx.membros().map((m) => ({ id: m.id, nome: m.nome, time: j.times.get(m.id) || null, pronto: j.prontos.has(m.id) })),
      pecas: j.pecas.map((p) => {
        const dono = donoDaPeca(j, p);
        return { id: p.id, time: p.time, x: p.x, y: p.y, dono, donoNome: dono ? j.ctx.nome(dono) : null };
      }),
      bola: { x: j.bola.x, y: j.bola.y },
      // só mostra a mira (e as muralhas) do próprio time
      jogadas: [...j.jogadas].filter(([peca]) => visivel(peca)).map(([peca, v]) => ({ peca, dx: v.dx, dy: v.dy, tipo: v.tipo })),
      muralhas: [...j.muralhas].filter(visivel),
      usos: meuTime ? {
        super: j.usos[meuTime].super - usosPendentes(j, meuTime, 'super'),
        muralha: j.usos[meuTime].muralha - usosPendentes(j, meuTime, 'muralha'),
      } : null,
      placar: j.placar,
      meta: j.meta,
      tempoMira: j.tempoMira,
      opcoes: { metas: METAS, tempos: TEMPOS },
      fimMira: j.fimMira,
      rodada: j.rodada,
      vencedor: j.vencedor,
      ultimoGol: j.ultimoGol,
    };
  },
};
