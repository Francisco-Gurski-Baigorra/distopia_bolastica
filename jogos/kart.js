'use strict';
// BOLA KART — corrida 3D. Cada navegador calcula o próprio kart e manda a posição
// ~15 vezes por segundo; o servidor repassa para os outros e cuida da largada,
// das chegadas e das poças de gosma jogadas na pista.

const VOLTAS = 3;
const CORES = ['#7fdc1f', '#e84393', '#00b4d8', '#fdcb6e', '#a29bfe', '#ff7675', '#55efc4', '#fab1a0'];
const num = (v, min, max) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : 0;
};

function limparTimers(j) {
  j.timers.forEach(clearTimeout);
  j.timers = [];
}

function terminar(j) {
  if (j.fase !== 'corrida') return;
  limparTimers(j);
  j.fase = 'fim';
  j.gosmas = [];
  if (j.chegadas[0]) j.ctx.aviso(`🏁 ${j.chegadas[0].nome} venceu a corrida do Bola Kart!`);
  j.ctx.enviar();
}

module.exports = {
  nome: 'Bola Kart',

  criar(ctx) {
    return { ctx, fase: 'lobby', corredores: new Map(), inicio: 0, chegadas: [], gosmas: [], proxGosma: 1, timers: [] };
  },

  acao(j, id, acao, d) {
    if (acao === 'entrar') {
      if (j.fase !== 'lobby' && j.fase !== 'fim') return j.ctx.avisar(id, 'Espere essa corrida acabar para entrar.');
      if (j.corredores.has(id)) return;
      if (j.corredores.size >= 8) return j.ctx.avisar(id, 'A corrida já tem 8 pilotos.');
      const usadas = new Set([...j.corredores.values()].map((c) => c.cor));
      j.corredores.set(id, { cor: CORES.find((c) => !usadas.has(c)) || CORES[0] });
    } else if (acao === 'sair') {
      if (j.fase === 'contagem' || j.fase === 'corrida') return;
      j.corredores.delete(id);
    } else if (acao === 'comecar') {
      if (j.fase !== 'lobby' && j.fase !== 'fim') return;
      for (const cid of [...j.corredores.keys()]) if (!j.ctx.naSala(cid)) j.corredores.delete(cid);
      if (!j.corredores.size) return j.ctx.avisar(id, 'Ninguém entrou na corrida ainda.');
      limparTimers(j);
      j.fase = 'contagem';
      j.inicio = Date.now() + 4000;
      j.chegadas = [];
      j.gosmas = [];
      j.ordemLargada = [...j.corredores.keys()];
      j.timers.push(setTimeout(() => {
        j.fase = 'corrida';
        j.ctx.enviar();
        j.timers.push(setTimeout(() => terminar(j), 8 * 60 * 1000)); // limite de 8 minutos
      }, 4000));
    } else if (acao === 'chegou') {
      if (j.fase !== 'corrida' || !j.corredores.has(id) || j.chegadas.some((c) => c.id === id)) return;
      j.chegadas.push({ id, nome: j.ctx.nome(id), tempo: Date.now() - j.inicio });
      j.ctx.aviso(`🏁 ${j.ctx.nome(id)} terminou em ${j.chegadas.length}º lugar!`);
      if (j.chegadas.length >= j.corredores.size) return terminar(j);
      if (j.chegadas.length === 1) j.timers.push(setTimeout(() => terminar(j), 45000)); // 45s para os outros
    } else if (acao === 'gosma') {
      if (j.fase !== 'corrida' || !j.corredores.has(id)) return;
      const g = { id: j.proxGosma++, x: num(d.x, -2000, 2000), z: num(d.z, -2000, 2000), dono: id };
      j.gosmas.push(g);
      if (j.gosmas.length > 30) j.gosmas.shift();
      j.ctx.evento('kart-gosma', g);
      return;
    } else if (acao === 'pisou') {
      const antes = j.gosmas.length;
      j.gosmas = j.gosmas.filter((g) => g.id !== d.id);
      if (j.gosmas.length !== antes) j.ctx.evento('kart-gosma-fim', { id: d.id, quem: j.ctx.nome(id) });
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
    if (!j.corredores.has(id) || !p || typeof p !== 'object') return;
    socket.to(j.ctx.canal).volatile.emit('kart-pos', {
      id,
      x: num(p.x, -3000, 3000), z: num(p.z, -3000, 3000), a: num(p.a, -1e6, 1e6), v: num(p.v, -100, 100),
      l: num(p.l, 0, 99) | 0, i: num(p.i, 0, 100000) | 0, c: !!p.c, s: !!p.s,
    });
  },

  sair(j, id) {
    j.corredores.delete(id);
    if (j.fase === 'corrida' && j.chegadas.filter((c) => j.corredores.has(c.id)).length >= j.corredores.size) terminar(j);
    if ((j.fase === 'corrida' || j.fase === 'contagem') && !j.corredores.size) {
      limparTimers(j);
      j.fase = 'lobby';
    }
  },

  destruir(j) {
    limparTimers(j);
  },

  visao(j, id) {
    return {
      fase: j.fase,
      voltas: VOLTAS,
      inicio: j.inicio,
      souCorredor: j.corredores.has(id),
      corredores: [...j.corredores].map(([cid, c]) => ({
        id: cid, nome: j.ctx.nome(cid), cor: c.cor, largada: (j.ordemLargada || []).indexOf(cid),
      })),
      chegadas: j.chegadas,
      gosmas: j.gosmas,
      jogadores: j.ctx.membros(),
    };
  },
};
