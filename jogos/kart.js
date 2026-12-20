'use strict';
// BOLA KART — corrida 3D.
// Cada navegador pilota o próprio kart e manda a posição ~15 vezes por segundo; o
// servidor repassa para os outros. O servidor também cuida da largada, das chegadas,
// dos bots, das bolas de meleca (que andam pela pista), das poças de gosma, das
// nuvens de pum e da bomba de chulé.

const PISTAS = require('../public/jogos/pistas.js');

const OPCOES_VOLTAS = [2, 3, 5];
const MAX_BOTS = 5;
const MAX_KARTS = 8;
const CORES = ['#ff6fae', '#3fa3ff', '#f6c344', '#a6d14b', '#ff8a3d', '#b07cff', '#35d0c0', '#ff5d6c'];
const NOMES_BOTS = ['Bot Chulé', 'Bot Meleca', 'Bot Remela', 'Bot Sovaco', 'Bot Caspa', 'Bot Cecê'];
const VEL_MAX = 33;
const VEL_TURBO = 48;
const TICK = 1000 / 15;
const LIMITE_CORRIDA = 8 * 60 * 1000;

const num = (v, min, max) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : 0;
};
const sortear = (lista) => lista[Math.floor(Math.random() * lista.length)];

// Itens que a caixa dá, com peso de acordo com a posição (f = 0 líder, 1 último)
function sortearItem(f, total) {
  const pesos = {
    gosma: 30 * (1 - f) + 8,
    escudo: 16 * (1 - f) + 6,
    meleca: 20,
    turbo: 14 + 16 * f,
    turbo3: 3 + 22 * f,
    pum: 8 + 10 * f,
    chule: total >= 3 && f > 0.5 ? 12 * f : 0,
  };
  let soma = 0;
  for (const k in pesos) soma += pesos[k];
  let r = Math.random() * soma;
  for (const k in pesos) {
    r -= pesos[k];
    if (r <= 0) return k;
  }
  return 'turbo';
}

function limparTimers(j) {
  j.timers.forEach(clearTimeout);
  j.timers = [];
  clearInterval(j.loop);
  j.loop = null;
}

function humanos(j) {
  return [...j.corredores.keys()].filter((id) => !j.bots.has(id));
}

// ---------- Situação de cada kart (humano ou bot) ----------
function estadoKart(j, id) {
  const bot = j.bots.get(id);
  if (bot) return { x: bot.x, z: bot.z, l: bot.l, i: bot.idx, c: bot.c, escudo: bot.escudoAte > Date.now() };
  const p = j.pos.get(id);
  if (!p) return null;
  return { x: p.x, z: p.z, l: p.l, i: p.i, c: p.c, escudo: p.e };
}

function progressoDe(j, id) {
  const chegou = j.chegadas.findIndex((c) => c.id === id);
  if (chegou >= 0) return 1e9 - chegou;
  const k = estadoKart(j, id);
  if (!k) return -1e6;
  return PISTAS.progresso(j.pista, k.l, k.i, k.c);
}

function classificacao(j) {
  return [...j.corredores.keys()].sort((a, b) => progressoDe(j, b) - progressoDe(j, a));
}

// ---------- Acertos ----------
function acertar(j, alvo, tipo, porId) {
  const bot = j.bots.get(alvo);
  const agora = Date.now();
  if (bot) {
    if (bot.escudoAte > agora) {
      bot.escudoAte = 0;
    } else if (tipo === 'pum') {
      bot.lentoAte = agora + 1600;
    } else {
      const dur = tipo === 'chule' ? 1800 : tipo === 'meleca' ? 1000 : 1200;
      bot.rodandoAte = agora + dur;
      bot.v *= tipo === 'chule' ? 0 : 0.35;
    }
  }
  j.ctx.evento('kart-atingido', { alvo, tipo, por: porId ? nomeDe(j, porId) : null, alvoNome: nomeDe(j, alvo) });
}

function nomeDe(j, id) {
  const bot = j.bots.get(id);
  return bot ? bot.nome : j.ctx.nome(id);
}

// ---------- Itens ----------
function soltarPerigo(j, tipo, x, z, dono) {
  const p = { id: j.proxId++, tipo, x, z, dono, ate: Date.now() + (tipo === 'pum' ? 3200 : 60000), atingidos: [] };
  j.perigos.push(p);
  if (j.perigos.length > 40) j.perigos.shift();
  j.ctx.evento('kart-perigo', { id: p.id, tipo, x, z, dono, ate: p.ate });
  if (tipo === 'pum') {
    // quem já está perto fica tonto na hora
    for (const id of j.corredores.keys()) {
      if (id === dono) continue;
      const k = estadoKart(j, id);
      if (k && Math.hypot(k.x - x, k.z - z) < 12) { p.atingidos.push(id); acertar(j, id, 'pum', dono); }
    }
  }
  return p;
}

function lancarMeleca(j, dono, idx, lateral) {
  const distancia = (num(idx, 0, j.pista.N - 1) + 3) * j.pista.passo;
  const ponto = PISTAS.pontoEm(j.pista, distancia, lateral);
  const p = { id: j.proxId++, dono, distancia, lateral: num(lateral, -12, 12), x: ponto.x, z: ponto.z, criada: Date.now(), ate: Date.now() + 5000 };
  j.projeteis.push(p);
}

function lancarChule(j, dono) {
  const ordem = classificacao(j).filter((id) => id !== dono && !j.chegadas.some((c) => c.id === id));
  const alvo = ordem[0];
  if (!alvo) return;
  const ate = Date.now() + 2600;
  j.ctx.evento('kart-chule', { alvo, alvoNome: nomeDe(j, alvo), porNome: nomeDe(j, dono), ate });
  j.timers.push(setTimeout(() => {
    if (j.fase === 'corrida' && j.corredores.has(alvo)) acertar(j, alvo, 'chule', dono);
  }, 2600));
}

function usarItem(j, id, tipo, d) {
  if (tipo === 'gosma') soltarPerigo(j, 'gosma', num(d.x, -3000, 3000), num(d.z, -3000, 3000), id);
  else if (tipo === 'pum') soltarPerigo(j, 'pum', num(d.x, -3000, 3000), num(d.z, -3000, 3000), id);
  else if (tipo === 'meleca') lancarMeleca(j, id, d.idx, d.lateral);
  else if (tipo === 'chule') lancarChule(j, id);
}

// ---------- Bots ----------
function criarBot(j, k) {
  const usadas = new Set([...j.corredores.values()].map((c) => c.cor));
  const nomesUsados = new Set([...j.bots.values()].map((b) => b.nome));
  const id = 'bot' + k;
  const bot = {
    id, nome: NOMES_BOTS.find((n) => !nomesUsados.has(n)) || 'Bot ' + k,
    habilidade: 0.78 + Math.random() * 0.14,
    distancia: 0, lateral: 0, latAlvo: 0, proxTroca: 0, v: 0, x: 0, z: 0, a: 0, idx: 0, l: 0, c: false,
    item: null, cargas: 0, usarEm: 0, rodandoAte: 0, lentoAte: 0, turboAte: 0, escudoAte: 0, giro: 0, terminou: false,
  };
  j.bots.set(id, bot);
  j.corredores.set(id, { cor: CORES.find((c) => !usadas.has(c)) || CORES[k % CORES.length], bot: true });
}

function ajustarBots(j) {
  for (const id of [...j.bots.keys()]) { j.bots.delete(id); j.corredores.delete(id); }
  const vagas = Math.max(0, MAX_KARTS - j.corredores.size);
  for (let k = 1; k <= Math.min(j.nBots, vagas); k++) criarBot(j, k);
}

function curvaAFrente(j, idx) {
  let k = 0;
  for (let s = 6; s < 46; s += 2) k = Math.max(k, j.pista.curvatura[(idx + s) % j.pista.N]);
  return k;
}

function passoBot(j, bot, dt, agora, ordem) {
  const P = j.pista;
  if (bot.terminou) {
    bot.v += (12 - bot.v) * Math.min(1, dt * 2);
  } else if (agora >= j.inicio) {
    const k = curvaAFrente(j, bot.idx);
    let alvo = Math.min(VEL_MAX * bot.habilidade, Math.sqrt(36 / Math.max(k, 1e-4)));
    if (bot.lentoAte > agora) alvo *= 0.55;
    // pequeno "elástico": quem está muito atrás corre um pouquinho mais
    const pos = ordem.indexOf(bot.id);
    if (pos > 0) alvo *= 1 + Math.min(0.08, pos * 0.015);
    if (bot.turboAte > agora) alvo = VEL_TURBO * 0.95;
    if (bot.rodandoAte > agora) {
      bot.giro += 14 * dt;
      bot.v *= 1 - 2.5 * dt;
    } else {
      bot.giro = 0;
      bot.v += Math.max(-40 * dt, Math.min((bot.turboAte > agora ? 60 : 22) * dt, alvo - bot.v));
    }
  }
  // faixa da pista: troca de vez em quando e desvia de gosma
  if (agora > bot.proxTroca) {
    bot.latAlvo = (Math.random() - 0.5) * (P.largura - 7);
    bot.proxTroca = agora + 2500 + Math.random() * 3000;
  }
  for (const p of j.perigos) {
    if (p.tipo !== 'gosma') continue;
    const r = PISTAS.acharIdx(P, p.x, p.z, bot.idx);
    const frente = (r.idx - bot.idx + P.N) % P.N;
    if (frente > 2 && frente < 22 && Math.abs(r.lateral - bot.latAlvo) < 3.2 && Math.random() < 0.85 * bot.habilidade) {
      bot.latAlvo = r.lateral > 0 ? r.lateral - 5 : r.lateral + 5;
      bot.latAlvo = Math.max(-(P.largura / 2 - 2), Math.min(P.largura / 2 - 2, bot.latAlvo));
    }
  }
  const dl = bot.latAlvo - bot.lateral;
  bot.lateral += Math.max(-7 * dt, Math.min(7 * dt, dl));
  bot.distancia += bot.v * dt;
  const pt = PISTAS.pontoEm(P, bot.distancia, bot.lateral);
  bot.x = pt.x;
  bot.z = pt.z;
  bot.idx = pt.idx;
  bot.a = Math.atan2(pt.tx, pt.tz) - Math.max(-0.3, Math.min(0.3, dl * 0.05));
  const voltas = Math.floor(bot.distancia / P.comprimento);
  bot.l = Math.max(0, voltas);
  bot.c = bot.distancia >= 0 && (bot.distancia % P.comprimento) > P.comprimento * 0.5;
  if (!bot.terminou && bot.distancia >= j.voltas * P.comprimento) {
    bot.terminou = true;
    chegou(j, bot.id, null);
  }
  if (agora < j.inicio || bot.terminou) return;
  // turbos no chão
  for (const t of P.turbos) {
    const a = P.amostras[t];
    if ((a.x - bot.x) ** 2 + (a.z - bot.z) ** 2 < 3.6 ** 2) bot.turboAte = Math.max(bot.turboAte, agora + 1100);
  }
  // caixas de item
  P.caixas.forEach((ci, n) => {
    [-5, 0, 5].forEach((off, m) => {
      const c = n * 3 + m;
      if ((j.caixas[c] || 0) > agora) return;
      const a = P.amostras[ci];
      if ((a.x + a.nx * off - bot.x) ** 2 + (a.z + a.nz * off - bot.z) ** 2 < 2.8 ** 2) {
        pegarCaixa(j, c);
        if (!bot.item) {
          const pos = ordem.indexOf(bot.id);
          bot.item = sortearItem(ordem.length > 1 ? pos / (ordem.length - 1) : 0, ordem.length);
          bot.cargas = bot.item === 'turbo3' ? 3 : 1;
          bot.usarEm = agora + 1200 + Math.random() * 2500;
        }
      }
    });
  });
  // gosma e pum no chão
  for (const p of [...j.perigos]) {
    const d = Math.hypot(p.x - bot.x, p.z - bot.z);
    if (p.tipo === 'gosma' && d < 2.4 && !(p.dono === bot.id && agora - (p.ate - 60000) < 1500)) {
      tirarPerigo(j, p.id, bot.nome);
      acertar(j, bot.id, 'gosma', p.dono);
    } else if (p.tipo === 'pum' && d < 6 && p.dono !== bot.id && !p.atingidos.includes(bot.id)) {
      p.atingidos.push(bot.id);
      acertar(j, bot.id, 'pum', p.dono);
    }
  }
  usarItemBot(j, bot, agora, ordem);
}

function usarItemBot(j, bot, agora, ordem) {
  if (!bot.item || agora < bot.usarEm || bot.rodandoAte > agora) return;
  const pos = ordem.indexOf(bot.id);
  const vizinho = (delta) => {
    const outro = ordem[pos + delta];
    const k = outro && estadoKart(j, outro);
    return k ? Math.hypot(k.x - bot.x, k.z - bot.z) : Infinity;
  };
  const espera = agora - bot.usarEm;
  let usar = false;
  if (bot.item === 'turbo' || bot.item === 'turbo3' || bot.item === 'escudo') usar = true;
  else if (bot.item === 'gosma') usar = vizinho(1) < 30 || espera > 6000;
  else if (bot.item === 'meleca') usar = vizinho(-1) < 70 || espera > 6000;
  else if (bot.item === 'pum') usar = vizinho(1) < 11 || vizinho(-1) < 11 || espera > 8000;
  else if (bot.item === 'chule') usar = pos > 0;
  if (!usar) return;
  const tipo = bot.item;
  if (tipo === 'turbo' || tipo === 'turbo3') bot.turboAte = agora + 1300;
  else if (tipo === 'escudo') bot.escudoAte = agora + 8000;
  else if (tipo === 'gosma') usarItem(j, bot.id, 'gosma', { x: bot.x - Math.sin(bot.a) * 4, z: bot.z - Math.cos(bot.a) * 4 });
  else if (tipo === 'pum') usarItem(j, bot.id, 'pum', { x: bot.x, z: bot.z });
  else if (tipo === 'meleca') usarItem(j, bot.id, 'meleca', { idx: bot.idx, lateral: bot.lateral });
  else if (tipo === 'chule') usarItem(j, bot.id, 'chule', {});
  bot.cargas--;
  if (bot.cargas > 0) bot.usarEm = agora + 1400;
  else bot.item = null;
}

// ---------- Caixas, poças e meleca ----------
function pegarCaixa(j, c) {
  const ate = Date.now() + 5000;
  j.caixas[c] = ate;
  j.ctx.evento('kart-caixa', { c, ate });
}

function tirarPerigo(j, id, quem) {
  const antes = j.perigos.length;
  j.perigos = j.perigos.filter((p) => p.id !== id);
  if (j.perigos.length !== antes) j.ctx.evento('kart-perigo-fim', { id, quem: quem || null });
}

function passoProjeteis(j, dt, agora) {
  const P = j.pista;
  for (const p of [...j.projeteis]) {
    // procura alguém logo à frente para mirar
    const alvoPerto = [...j.corredores.keys()].map((id) => ({ id, k: estadoKart(j, id) }))
      .filter(({ id, k }) => k && id !== p.dono)
      .map(({ id, k }) => {
        const r = PISTAS.acharIdx(P, k.x, k.z, Math.round(p.distancia / P.passo));
        const frente = ((r.idx * P.passo - (p.distancia % P.comprimento)) + P.comprimento) % P.comprimento;
        return { id, k, frente, lateral: r.lateral };
      })
      .filter((a) => a.frente < 30)
      .sort((a, b) => a.frente - b.frente)[0];
    const alvoLat = alvoPerto ? alvoPerto.lateral : 0;
    p.lateral += Math.max(-9 * dt, Math.min(9 * dt, alvoLat - p.lateral));
    p.distancia += 62 * dt;
    const pt = PISTAS.pontoEm(P, p.distancia, p.lateral);
    p.x = pt.x;
    p.z = pt.z;
    let acertou = null;
    for (const id of j.corredores.keys()) {
      if (id === p.dono && agora - p.criada < 900) continue;
      if (j.chegadas.some((c) => c.id === id)) continue;
      const k = estadoKart(j, id);
      if (k && Math.hypot(k.x - p.x, k.z - p.z) < 3.6) { acertou = id; break; }
    }
    if (acertou || agora > p.ate) {
      j.projeteis = j.projeteis.filter((q) => q !== p);
      if (acertou) acertar(j, acertou, 'meleca', p.dono);
      j.ctx.evento('kart-meleca-fim', { id: p.id, x: p.x, z: p.z });
    }
  }
}

function tique(j) {
  if (j.fase !== 'contagem' && j.fase !== 'corrida') return;
  const agora = Date.now();
  const dt = TICK / 1000;
  const ordem = classificacao(j);
  for (const bot of j.bots.values()) passoBot(j, bot, dt, agora, ordem);
  passoProjeteis(j, dt, agora);
  const vencidos = j.perigos.filter((p) => p.ate < agora);
  for (const p of vencidos) tirarPerigo(j, p.id);
  if (j.bots.size || j.projeteis.length) {
    j.ctx.eventoVolatil('kart-tique', {
      bots: [...j.bots.values()].map((b) => [b.id, r1(b.x), r1(b.z), r2(b.a + b.giro), r1(b.v), b.l, b.idx, b.c ? 1 : 0,
        b.rodandoAte > agora ? 1 : 0, b.escudoAte > agora ? 1 : 0, b.turboAte > agora ? 1 : 0]),
      proj: j.projeteis.map((p) => [p.id, r1(p.x), r1(p.z)]),
    });
  }
}
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

// ---------- Corrida ----------
function chegou(j, id, melhor) {
  if (j.chegadas.some((c) => c.id === id)) return;
  const bot = j.bots.has(id);
  j.chegadas.push({ id, nome: nomeDe(j, id), tempo: Date.now() - j.inicio, melhor: melhor || null, bot });
  if (!bot) j.ctx.aviso(`${nomeDe(j, id)} terminou em ${j.chegadas.length}º lugar!`, 'flag');
  const faltamHumanos = humanos(j).filter((h) => !j.chegadas.some((c) => c.id === h));
  if (!faltamHumanos.length) return terminar(j);
  if (!bot && j.chegadas.filter((c) => !c.bot).length === 1) j.timers.push(setTimeout(() => terminar(j), 45000));
  j.ctx.enviar();
}

function terminar(j) {
  if (j.fase !== 'corrida') return;
  limparTimers(j);
  j.fase = 'fim';
  // quem não terminou entra na ordem em que estava
  j.naoTerminaram = classificacao(j).filter((id) => !j.chegadas.some((c) => c.id === id))
    .map((id) => ({ id, nome: nomeDe(j, id), bot: j.bots.has(id) }));
  j.perigos = [];
  j.projeteis = [];
  const venc = j.chegadas[0];
  if (venc) {
    j.ctx.aviso(`${venc.nome} venceu a corrida do Bola Kart na pista ${j.pista.def.nome}!`, 'trophy');
    if (!venc.bot) j.ctx.vitoria([venc.id]);
  }
  j.ctx.enviar();
}

function comecar(j) {
  for (const cid of humanos(j)) if (!j.ctx.naSala(cid)) j.corredores.delete(cid);
  if (!humanos(j).length) return false;
  ajustarBots(j);
  limparTimers(j);
  j.fase = 'contagem';
  j.inicio = Date.now() + 4500;
  j.chegadas = [];
  j.naoTerminaram = [];
  j.perigos = [];
  j.projeteis = [];
  j.caixas = [];
  j.pos.clear();
  j.pista = PISTAS.montarPista(j.pistaId);
  j.ordemLargada = [...j.corredores.keys()].sort(() => Math.random() - 0.5);
  j.ordemLargada.forEach((id, k) => {
    const bot = j.bots.get(id);
    if (!bot) return;
    const p = PISTAS.posicaoLargada(j.pista, k);
    Object.assign(bot, { distancia: p.distancia, lateral: p.lateral, latAlvo: p.lateral, x: p.x, z: p.z, a: p.a, idx: p.idx,
      v: 0, l: 0, c: false, item: null, cargas: 0, rodandoAte: 0, lentoAte: 0, turboAte: 0, escudoAte: 0, terminou: false,
      proxTroca: j.inicio + 1500 + Math.random() * 2000 });
  });
  j.loop = setInterval(() => { try { tique(j); } catch (e) { console.error('kart', e); } }, TICK);
  j.timers.push(setTimeout(() => {
    j.fase = 'corrida';
    j.ctx.enviar();
    j.timers.push(setTimeout(() => terminar(j), LIMITE_CORRIDA));
  }, 4500));
  j.ctx.evento('kart-largada', {});
  return true;
}

module.exports = {
  nome: 'Bola Kart',

  criar(ctx) {
    return {
      ctx, fase: 'lobby', corredores: new Map(), bots: new Map(), pos: new Map(), inicio: 0, chegadas: [], naoTerminaram: [],
      perigos: [], projeteis: [], caixas: [], proxId: 1, timers: [], loop: null,
      pistaId: 'pantano', pista: PISTAS.montarPista('pantano'), voltas: 3, nBots: 2,
    };
  },

  acao(j, id, acao, d) {
    const noLobby = j.fase === 'lobby' || j.fase === 'fim';
    if (acao === 'entrar') {
      if (!noLobby) return j.ctx.avisar(id, 'Espere essa corrida acabar para entrar.');
      if (j.corredores.has(id)) return;
      if (humanos(j).length >= MAX_KARTS) return j.ctx.avisar(id, 'A corrida já tem 8 pilotos.');
      const usadas = new Set([...j.corredores.values()].filter((c) => !c.bot).map((c) => c.cor));
      j.corredores.set(id, { cor: CORES.find((c) => !usadas.has(c)) || CORES[0] });
      ajustarBots(j);
    } else if (acao === 'sair') {
      if (!noLobby) return;
      j.corredores.delete(id);
      ajustarBots(j);
    } else if (acao === 'cor') {
      if (!noLobby || !j.corredores.has(id) || !CORES.includes(d.cor)) return;
      const dono = [...j.corredores].find(([cid, c]) => c.cor === d.cor && cid !== id);
      if (dono && !j.bots.has(dono[0])) return j.ctx.avisar(id, 'Essa cor já é de outra pessoa.');
      if (dono) j.corredores.get(dono[0]).cor = j.corredores.get(id).cor; // troca com o bot
      j.corredores.get(id).cor = d.cor;
    } else if (acao === 'pista') {
      if (!noLobby || !PISTAS.PISTAS.some((p) => p.id === d.id)) return;
      j.pistaId = d.id;
      j.pista = PISTAS.montarPista(d.id);
    } else if (acao === 'voltas') {
      if (!noLobby || !OPCOES_VOLTAS.includes(Number(d.n))) return;
      j.voltas = Number(d.n);
    } else if (acao === 'bots') {
      if (!noLobby) return;
      j.nBots = num(Math.round(d.n), 0, MAX_BOTS);
      ajustarBots(j);
    } else if (acao === 'comecar') {
      if (!noLobby) return;
      if (!comecar(j)) return j.ctx.avisar(id, 'Ninguém entrou na corrida ainda.');
    } else if (acao === 'chegou') {
      if (j.fase !== 'corrida' || !j.corredores.has(id) || j.bots.has(id)) return;
      chegou(j, id, num(d.melhor, 0, 10 * 60 * 1000) || null);
      return;
    } else if (acao === 'item') {
      if (j.fase !== 'corrida' || !j.corredores.has(id) || j.bots.has(id)) return;
      if (!['gosma', 'pum', 'meleca', 'chule'].includes(d.tipo)) return;
      const agora = Date.now();
      j.ultimoItem = j.ultimoItem || new Map();
      if (agora - (j.ultimoItem.get(id) || 0) < 400) return; // anti-spam
      j.ultimoItem.set(id, agora);
      usarItem(j, id, d.tipo, d);
      return;
    } else if (acao === 'pisou') {
      if (j.fase !== 'corrida') return;
      tirarPerigo(j, Number(d.id), j.ctx.nome(id));
      return;
    } else if (acao === 'caixa') {
      if (j.fase !== 'corrida') return;
      const c = Number(d.c);
      if (!Number.isInteger(c) || c < 0 || c >= j.pista.caixas.length * 3) return;
      if ((j.caixas[c] || 0) > Date.now()) return;
      pegarCaixa(j, c);
      return;
    } else if (acao === 'novo') {
      if (j.fase !== 'fim') return;
      j.fase = 'lobby';
    } else {
      return;
    }
    j.ctx.enviar();
  },

  posicao(j, id, p, socket) {
    if (!j.corredores.has(id) || j.bots.has(id) || !p || typeof p !== 'object') return;
    const dados = {
      id,
      x: num(p.x, -3000, 3000), z: num(p.z, -3000, 3000), a: num(p.a, -1e6, 1e6), v: num(p.v, -100, 100),
      l: num(p.l, 0, 99) | 0, i: num(p.i, 0, 100000) | 0, c: !!p.c, s: !!p.s, e: !!p.e, b: !!p.b, d: num(p.d, 0, 2) | 0,
    };
    j.pos.set(id, dados);
    socket.to(j.ctx.canal).volatile.emit('kart-pos', dados);
  },

  sair(j, id) {
    if (!j.corredores.has(id) || j.bots.has(id)) return;
    j.corredores.delete(id);
    j.pos.delete(id);
    const restam = humanos(j);
    if ((j.fase === 'corrida' || j.fase === 'contagem') && !restam.length) {
      limparTimers(j);
      j.fase = 'lobby';
      ajustarBots(j);
      return;
    }
    if (j.fase === 'corrida' && restam.every((h) => j.chegadas.some((c) => c.id === h))) terminar(j);
    if (j.fase === 'lobby' || j.fase === 'fim') ajustarBots(j);
  },

  participantes(j) {
    return humanos(j);
  },

  destruir(j) {
    limparTimers(j);
  },

  visao(j, id) {
    const agora = Date.now();
    return {
      fase: j.fase,
      voltas: j.voltas,
      pista: j.pistaId,
      nBots: j.nBots,
      inicio: j.inicio,
      souCorredor: j.corredores.has(id),
      corredores: [...j.corredores].map(([cid, c]) => ({
        id: cid, nome: nomeDe(j, cid), cor: c.cor, bot: !!c.bot, largada: (j.ordemLargada || []).indexOf(cid),
      })),
      chegadas: j.chegadas,
      naoTerminaram: j.naoTerminaram,
      perigos: j.perigos.map((p) => ({ id: p.id, tipo: p.tipo, x: p.x, z: p.z, dono: p.dono, ate: p.ate })),
      caixas: j.caixas.map((ate, c) => (ate > agora ? [c, ate] : null)).filter(Boolean),
      opcoes: {
        voltas: OPCOES_VOLTAS, maxBots: MAX_BOTS, cores: CORES,
        pistas: PISTAS.PISTAS.map((p) => ({ id: p.id, nome: p.nome, descricao: p.descricao })),
      },
      jogadores: j.ctx.membros(),
    };
  },
};

// usado só nos testes automáticos
module.exports._teste = { tique, sortearItem };
