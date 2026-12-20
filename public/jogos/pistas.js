'use strict';
// PISTAS DO BOLA KART — usado no navegador e no servidor (os bots seguem a mesma pista).
// Cada pista é uma curva fechada (Catmull-Rom centrípeta) amostrada em N pontos
// igualmente espaçados.

(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.PISTAS_KART = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const N = 1000;

  const PISTAS = [
    {
      id: 'pantano',
      nome: 'Pântano Grudento',
      descricao: 'Curvas largas no meio da lama verde. Boa para aprender.',
      escala: 1.35,
      largura: 17,
      pontos: [
        [0, 0], [90, -5], [170, -30], [215, -95], [205, -175], [150, -225], [70, -235], [10, -200],
        [-20, -140], [-75, -110], [-150, -130], [-215, -185], [-275, -160], [-290, -80], [-250, -10],
        [-185, 22], [-120, 12], [-60, 5],
      ],
      tema: {
        ceu: '#1b2a1a', neblina: [90, 340], chao: '#24401c', manchas: ['rgba(166,209,75,0.12)', 'rgba(10,25,5,0.28)'],
        asfalto: [0.24, 0.22, 0.27], zebra: [[0.65, 0.82, 0.29], [0.95, 0.95, 0.95]], meio: [0.85, 0.85, 0.7],
        luzCeu: '#e3ffc4', luzChao: '#22301a', portico: '#a6d14b', textoPortico: '#d8ff8a', fundoPortico: '#1a2a12',
        decoracao: 'pantano',
      },
    },
    {
      id: 'chiclete',
      nome: 'Fábrica de Chiclete',
      descricao: 'Retas compridas e um S no meio das bolas de chiclete gigantes. A mais rápida.',
      escala: 1.4,
      largura: 18,
      pontos: [
        [0, 0], [120, 0], [220, 10], [280, 60], [290, 140], [250, 200], [180, 215], [120, 185],
        [90, 130], [40, 110], [-20, 140], [-60, 200], [-130, 230], [-210, 210], [-260, 150],
        [-250, 80], [-200, 40], [-120, 20], [-60, 5],
      ],
      tema: {
        ceu: '#3a1d33', neblina: [100, 360], chao: '#8a3d6a', manchas: ['rgba(255,170,210,0.16)', 'rgba(60,10,40,0.25)'],
        asfalto: [0.27, 0.2, 0.28], zebra: [[1.0, 0.44, 0.68], [0.97, 0.95, 0.97]], meio: [1.0, 0.85, 0.92],
        luzCeu: '#ffe1f0', luzChao: '#4a2040', portico: '#ff6fae', textoPortico: '#ffd1e6', fundoPortico: '#3a1230',
        decoracao: 'chiclete',
      },
    },
    {
      id: 'lixao',
      nome: 'Lixão Mostarda',
      descricao: 'Cheia de curvas entre pilhas de pneu e poças de mostarda.',
      escala: 1.45,
      largura: 17,
      pontos: [
        [0, 0], [100, -10], [180, -60], [200, -140], [150, -190], [80, -170], [40, -110], [-20, -90],
        [-60, -140], [-40, -220], [-100, -270], [-190, -250], [-230, -180], [-200, -110], [-230, -50],
        [-190, 10], [-110, 20], [-50, 10],
      ],
      tema: {
        ceu: '#2e2416', neblina: [90, 330], chao: '#6b5524', manchas: ['rgba(246,195,68,0.16)', 'rgba(40,25,5,0.3)'],
        asfalto: [0.25, 0.23, 0.22], zebra: [[0.96, 0.76, 0.27], [0.2, 0.18, 0.16]], meio: [0.95, 0.85, 0.5],
        luzCeu: '#fff0c9', luzChao: '#3a2c12', portico: '#f6c344', textoPortico: '#ffe9a8', fundoPortico: '#2c200c',
        decoracao: 'lixao',
      },
    },
  ];

  // Ponto da Catmull-Rom centrípeta entre p1 e p2
  function catmull(p0, p1, p2, p3, u) {
    const d = (a, b) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1e-4;
    const t0 = 0;
    const t1 = t0 + d(p0, p1);
    const t2 = t1 + d(p1, p2);
    const t3 = t2 + d(p2, p3);
    const t = t1 + (t2 - t1) * u;
    const mix = (a, b, ta, tb) => [
      ((tb - t) / (tb - ta)) * a[0] + ((t - ta) / (tb - ta)) * b[0],
      ((tb - t) / (tb - ta)) * a[1] + ((t - ta) / (tb - ta)) * b[1],
    ];
    const A1 = mix(p0, p1, t0, t1);
    const A2 = mix(p1, p2, t1, t2);
    const A3 = mix(p2, p3, t2, t3);
    const B1 = mix(A1, A2, t0, t2);
    const B2 = mix(A2, A3, t1, t3);
    return mix(B1, B2, t1, t2);
  }

  const cache = {};
  function montarPista(id) {
    if (cache[id]) return cache[id];
    const def = PISTAS.find((p) => p.id === id) || PISTAS[0];
    const P = def.pontos.map(([x, z]) => [x * def.escala, z * def.escala]);
    const n = P.length;
    // polilinha densa
    const densa = [];
    for (let i = 0; i < n; i++) {
      const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
      for (let k = 0; k < 60; k++) densa.push(catmull(p0, p1, p2, p3, k / 60));
    }
    const acum = [0];
    for (let i = 1; i <= densa.length; i++) {
      const a = densa[i - 1], b = densa[i % densa.length];
      acum.push(acum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const comprimento = acum[acum.length - 1];
    const passo = comprimento / N;
    // reamostra em N pontos igualmente espaçados
    const pts = [];
    let j = 0;
    for (let i = 0; i < N; i++) {
      const alvo = i * passo;
      while (acum[j + 1] < alvo) j++;
      const f = (alvo - acum[j]) / (acum[j + 1] - acum[j] || 1);
      const a = densa[j], b = densa[(j + 1) % densa.length];
      pts.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    }
    const amostras = pts.map((p, i) => {
      const q = pts[(i + 1) % N], o = pts[(i - 1 + N) % N];
      let tx = q[0] - o[0], tz = q[1] - o[1];
      const t = Math.hypot(tx, tz) || 1;
      tx /= t; tz /= t;
      return { x: p[0], z: p[1], tx, tz, nx: -tz, nz: tx };
    });
    // curvatura (quanto a pista vira por unidade de comprimento)
    const curvatura = amostras.map((a, i) => {
      const b = amostras[(i + 4) % N];
      const ang = Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz);
      return Math.abs(ang) / (passo * 4);
    });
    // turbos nos trechos mais retos, caixas de item espalhadas
    const suave = curvatura.map((_, i) => {
      let s = 0;
      for (let k = -12; k <= 12; k++) s += curvatura[(i + k + N) % N];
      return s;
    });
    const turbos = [];
    const ordem = [...suave.keys()].sort((a, b) => suave[a] - suave[b]);
    for (const i of ordem) {
      if (turbos.length >= 4) break;
      if (i < N * 0.06 || i > N * 0.94) continue;
      if (turbos.every((t) => Math.min(Math.abs(t - i), N - Math.abs(t - i)) > N / 7)) turbos.push(i);
    }
    turbos.sort((a, b) => a - b);
    const caixas = [0.2, 0.47, 0.74].map((f) => {
      let i = Math.round(N * f);
      // evita colocar caixa em cima de um turbo
      while (turbos.some((t) => Math.abs(t - i) < 25)) i += 15;
      return i % N;
    });
    const pista = { id: def.id, def, N, amostras, comprimento, passo, curvatura, turbos, caixas, largura: def.largura };
    cache[id] = pista;
    return pista;
  }

  // Ponto mais próximo da pista (procura perto do último índice conhecido)
  function acharIdx(pista, x, z, idx0) {
    const A = pista.amostras;
    const n = pista.N;
    let melhor = Infinity, melhorI = idx0 | 0;
    const busca = (de, ate, salto) => {
      for (let k = de; k <= ate; k += salto) {
        const i = ((k % n) + n) % n;
        const d = (A[i].x - x) ** 2 + (A[i].z - z) ** 2;
        if (d < melhor) { melhor = d; melhorI = i; }
      }
    };
    busca((idx0 | 0) - 50, (idx0 | 0) + 50, 1);
    if (melhor > 45 * 45) {
      busca(0, n - 1, 3);
      busca(melhorI - 4, melhorI + 4, 1);
    }
    const a = A[melhorI];
    const lateral = (x - a.x) * a.nx + (z - a.z) * a.nz;
    return { idx: melhorI, dist: Math.sqrt(melhor), lateral };
  }

  // Posição numa distância qualquer ao longo da pista (com deslocamento lateral)
  function pontoEm(pista, distancia, lateral) {
    const n = pista.N;
    let s = (distancia / pista.passo) % n;
    if (s < 0) s += n;
    const i = Math.floor(s);
    const f = s - i;
    const a = pista.amostras[i], b = pista.amostras[(i + 1) % n];
    const x = a.x + (b.x - a.x) * f;
    const z = a.z + (b.z - a.z) * f;
    return { x: x + a.nx * lateral, z: z + a.nz * lateral, idx: i, tx: a.tx, tz: a.tz, nx: a.nx, nz: a.nz };
  }

  // Progresso na corrida (para saber quem está na frente)
  function progresso(pista, volta, idx, passouMeio) {
    const n = pista.N;
    return volta * n + (idx > n * 0.85 && !passouMeio ? idx - n : idx);
  }

  // Posição de largada k (fila dupla atrás da linha)
  function posicaoLargada(pista, k) {
    const n = pista.N;
    const fila = Math.floor(k / 2);
    const recuo = 6 + fila * 6;
    const i = (n - recuo + n) % n;
    const a = pista.amostras[i];
    const lado = k % 2 ? -3.8 : 3.8;
    return { x: a.x + a.nx * lado, z: a.z + a.nz * lado, a: Math.atan2(a.tx, a.tz), idx: i, distancia: -recuo * pista.passo, lateral: lado };
  }

  return { N, PISTAS, montarPista, acharIdx, pontoEm, progresso, posicaoLargada };
});
