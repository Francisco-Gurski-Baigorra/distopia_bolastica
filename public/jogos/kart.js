'use strict';
// BOLA KART — corrida 3D no navegador (usa three.js, que vem na pasta public/vendor).
// Cada um pilota o próprio kart no seu navegador e manda a posição para os outros.

MODULOS_JOGO.kart = (() => {
  // ---------- Pista ----------
  const PONTOS = [
    [0, 0], [90, -5], [170, -30], [215, -95], [205, -175], [150, -225], [70, -235], [10, -200],
    [-20, -140], [-75, -110], [-150, -130], [-215, -185], [-275, -160], [-290, -80], [-250, -10],
    [-185, 22], [-120, 12], [-60, 5],
  ];
  const N = 800;              // amostras da pista
  const LARGURA = 17;
  const TURBOS = [120, 330, 560, 700];
  const CAIXAS = [200, 450, 640];
  const VEL_MAX = 33, VEL_TURBO = 48, VEL_FORA = 14, VEL_RE = 10;

  let THREE = null;
  let raiz, palco, hud, painel, centro, minimapa, mm;
  let renderer = null, cena, camera, observador, raf = null;
  let e = null, pista = null, meu = null;
  const remotos = new Map(); // id -> { grupo, cabeca, alvo, l, i, c, s, nome }
  const gosmas = new Map();  // id -> { x, z, malha, dono, criada }
  let caixas = [];
  let turbos = [];
  const teclas = {};
  let ultimoEnvio = 0, ultimoT = 0, mensagem = { texto: '', ate: 0 };
  let montado = false;

  // ---------- Montagem ----------
  function montar(el) {
    montado = true;
    raiz = criarEl('div', 'kart');
    palco = criarEl('div', 'kart-palco');
    hud = criarEl('div', 'kart-hud');
    hud.innerHTML = `
      <div class="kart-hud-esq"><div class="kart-volta"></div><div class="kart-pos"></div><div class="kart-tempo"></div><div class="kart-vel"></div></div>
      <div class="kart-item"><small>ITEM</small><span class="kart-item-icone"></span><small class="kart-item-nome">Espaço para usar</small></div>
      <div class="kart-ajuda">↑ W acelera · ↓ S freia/ré · ← → A D vira · Espaço usa item · R volta para a pista</div>`;
    centro = criarEl('div', 'kart-centro');
    minimapa = criarEl('canvas', 'kart-minimapa');
    minimapa.width = 220; minimapa.height = 170;
    mm = minimapa.getContext('2d');
    painel = criarEl('div', 'kart-painel');
    painel.append(criarEl('div', 'kart-carregando', 'Carregando a pista...'));
    raiz.append(palco, hud, centro, minimapa, painel);
    el.append(raiz);
    window.addEventListener('keydown', teclaDown);
    window.addEventListener('keyup', teclaUp);
    window.addEventListener('blur', soltarTeclas);
    import('/vendor/three.module.min.js')
      .then((mod) => { if (montado) { THREE = mod; iniciarCena(); } })
      .catch((err) => { console.error(err); painel.replaceChildren(criarEl('div', 'kart-carregando', 'Não consegui carregar o 3D. Atualize a página (Ctrl + F5).')); });
  }

  function desmontar() {
    montado = false;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', teclaDown);
    window.removeEventListener('keyup', teclaUp);
    window.removeEventListener('blur', soltarTeclas);
    if (observador) observador.disconnect();
    if (renderer) { renderer.dispose(); renderer.forceContextLoss && renderer.forceContextLoss(); }
    renderer = null; remotos.clear(); gosmas.clear(); meu = null; pista = null; e = null;
  }

  // ---------- Teclado ----------
  const MAPA = { ArrowUp: 'cima', KeyW: 'cima', ArrowDown: 'baixo', KeyS: 'baixo', ArrowLeft: 'esq', KeyA: 'esq', ArrowRight: 'dir', KeyD: 'dir', Space: 'item', KeyE: 'item', KeyR: 'reset' };
  function jogoVisivel() { return !$('#area-jogo').hidden; }
  function teclaDown(ev) {
    const t = ev.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    const acao = MAPA[ev.code];
    if (!acao || !jogoVisivel()) return;
    ev.preventDefault();
    if (acao === 'item' && !teclas.item) usarItem();
    if (acao === 'reset' && !teclas.reset) voltarParaPista();
    teclas[acao] = true;
  }
  function teclaUp(ev) {
    const acao = MAPA[ev.code];
    if (acao) teclas[acao] = false;
  }
  function soltarTeclas() { for (const k in teclas) teclas[k] = false; }

  // ---------- Cena 3D ----------
  function iniciarCena() {
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch (err) {
      painel.replaceChildren(criarEl('div', 'kart-carregando', 'Seu navegador não conseguiu abrir o 3D (WebGL). Tente no Chrome ou Edge atualizado.'));
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    palco.append(renderer.domElement);
    cena = new THREE.Scene();
    cena.background = new THREE.Color('#0d1a09');
    cena.fog = new THREE.Fog('#0d1a09', 90, 330);
    camera = new THREE.PerspectiveCamera(68, 1, 0.5, 900);
    cena.add(new THREE.HemisphereLight('#d9ffb0', '#1b2a10', 1.1));
    const sol = new THREE.DirectionalLight('#ffffff', 1.1);
    sol.position.set(80, 160, 60);
    cena.add(sol);
    construirPista();
    observador = new ResizeObserver(redimensionar);
    observador.observe(palco);
    redimensionar();
    ultimoT = performance.now();
    raf = requestAnimationFrame(quadro);
    if (e) atualizar(e);
  }

  function redimensionar() {
    if (!renderer) return;
    const w = palco.clientWidth || 1, h = palco.clientHeight || 1;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function texturaCanvas(w, h, desenhar, repetir) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    desenhar(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (repetir) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repetir[0], repetir[1]); }
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function construirPista() {
    const curva = new THREE.CatmullRomCurve3(PONTOS.map(([x, z]) => new THREE.Vector3(x * 1.35, 0, z * 1.35)), true, 'centripetal');
    const pts = curva.getSpacedPoints(N);
    const amostras = [];
    for (let i = 0; i < N; i++) {
      const p = pts[i], q = pts[(i + 1) % N];
      let tx = q.x - p.x, tz = q.z - p.z;
      const t = Math.hypot(tx, tz) || 1;
      tx /= t; tz /= t;
      amostras.push({ x: p.x, z: p.z, tx, tz, nx: -tz, nz: tx });
    }
    pista = { amostras };

    // chão com manchas de gosma
    const chao = new THREE.Mesh(
      new THREE.PlaneGeometry(1600, 1600),
      new THREE.MeshLambertMaterial({ map: texturaCanvas(256, 256, (g, w, h) => {
        g.fillStyle = '#1e3d12'; g.fillRect(0, 0, w, h);
        for (let k = 0; k < 140; k++) {
          g.fillStyle = Math.random() < 0.5 ? 'rgba(127,220,31,0.10)' : 'rgba(10,25,5,0.25)';
          g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 3 + Math.random() * 18, 0, Math.PI * 2); g.fill();
        }
      }, [60, 60]) }),
    );
    chao.rotation.x = -Math.PI / 2;
    chao.position.y = -0.05;
    cena.add(chao);

    // asfalto + zebras
    cena.add(faixa(-LARGURA / 2, LARGURA / 2, 0.02, () => [0.23, 0.21, 0.27]));
    const zebra = (i) => (Math.floor(i / 5) % 2 ? [0.5, 0.86, 0.12] : [0.95, 0.95, 0.95]);
    cena.add(faixa(LARGURA / 2, LARGURA / 2 + 1.6, 0.04, zebra));
    cena.add(faixa(-LARGURA / 2 - 1.6, -LARGURA / 2, 0.04, zebra));
    // linha do meio tracejada
    cena.add(faixa(-0.25, 0.25, 0.03, (i) => (Math.floor(i / 4) % 2 ? [0.23, 0.21, 0.27] : [0.85, 0.85, 0.7])));

    // linha de chegada xadrez
    const a0 = amostras[0];
    const chegada = new THREE.Mesh(
      new THREE.PlaneGeometry(LARGURA, 3),
      new THREE.MeshBasicMaterial({ map: texturaCanvas(160, 32, (g) => {
        for (let x = 0; x < 20; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); }
      }) }),
    );
    chegada.rotation.x = -Math.PI / 2;
    chegada.rotation.z = Math.atan2(a0.tx, a0.tz);
    chegada.position.set(a0.x, 0.06, a0.z);
    cena.add(chegada);
    // pórtico
    const portico = new THREE.Group();
    const matP = new THREE.MeshLambertMaterial({ color: '#7fdc1f' });
    for (const lado of [-1, 1]) {
      const poste = new THREE.Mesh(new THREE.BoxGeometry(0.8, 8, 0.8), matP);
      poste.position.set(lado * (LARGURA / 2 + 2), 4, 0);
      portico.add(poste);
    }
    const faixaTopo = new THREE.Mesh(
      new THREE.BoxGeometry(LARGURA + 5, 2, 0.6),
      new THREE.MeshBasicMaterial({ map: texturaCanvas(512, 64, (g, w, h) => {
        g.fillStyle = '#10200a'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#c2ff4a'; g.font = 'bold 44px Creepster, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('BOLA KART', w / 2, h / 2 + 2);
      }) }),
    );
    faixaTopo.position.y = 8;
    portico.add(faixaTopo);
    portico.position.set(a0.x, 0, a0.z);
    portico.rotation.y = Math.atan2(a0.nx, a0.nz);
    cena.add(portico);

    // turbos
    const texTurbo = texturaCanvas(64, 64, (g) => {
      g.fillStyle = '#ff9f1a'; g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#fff3';
      for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(10, 58 - k * 20); g.lineTo(32, 40 - k * 20); g.lineTo(54, 58 - k * 20); g.lineTo(54, 50 - k * 20); g.lineTo(32, 32 - k * 20); g.lineTo(10, 50 - k * 20); g.fill(); }
    });
    turbos = TURBOS.map((i) => {
      const a = amostras[i];
      const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({ map: texTurbo }));
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = Math.atan2(a.tx, a.tz) + Math.PI;
      m.position.set(a.x, 0.07, a.z);
      cena.add(m);
      return { x: a.x, z: a.z };
    });

    // caixas de item
    const texCaixa = texturaCanvas(64, 64, (g) => {
      const grad = g.createLinearGradient(0, 0, 64, 64);
      grad.addColorStop(0, '#c2ff4a'); grad.addColorStop(1, '#a55eea');
      g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#fff'; g.font = 'bold 44px Nunito, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 32, 35);
    });
    const matCaixa = new THREE.MeshLambertMaterial({ map: texCaixa, transparent: true, opacity: 0.9 });
    caixas = [];
    for (const i of CAIXAS) {
      const a = amostras[i];
      for (const off of [-5, 0, 5]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), matCaixa);
        const x = a.x + a.nx * off, z = a.z + a.nz * off;
        m.position.set(x, 1.4, z);
        cena.add(m);
        caixas.push({ x, z, malha: m, voltaEm: 0 });
      }
    }

    // decoração: árvores e bolhas de gosma longe da pista
    const matTronco = new THREE.MeshLambertMaterial({ color: '#4a3420' });
    const matCopa = new THREE.MeshLambertMaterial({ color: '#2e7d1a' });
    const matBolha = new THREE.MeshLambertMaterial({ color: '#7fdc1f', emissive: '#2f6b0a', transparent: true, opacity: 0.85 });
    const geoTronco = new THREE.CylinderGeometry(0.5, 0.7, 3, 6);
    const geoCopa = new THREE.ConeGeometry(3, 7, 7);
    const geoBolha = new THREE.SphereGeometry(1, 12, 10);
    let colocadas = 0;
    for (let tent = 0; tent < 900 && colocadas < 220; tent++) {
      const x = (Math.random() - 0.5) * 760 - 60, z = (Math.random() - 0.5) * 560 - 150;
      if (distanciaPista(x, z) < LARGURA / 2 + 8) continue;
      colocadas++;
      if (Math.random() < 0.7) {
        const t = new THREE.Mesh(geoTronco, matTronco);
        const c = new THREE.Mesh(geoCopa, matCopa);
        const s = 0.7 + Math.random() * 0.9;
        t.position.set(x, 1.5 * s, z); t.scale.setScalar(s);
        c.position.set(x, 6 * s, z); c.scale.setScalar(s);
        cena.add(t, c);
      } else {
        const b = new THREE.Mesh(geoBolha, matBolha);
        const s = 1 + Math.random() * 3;
        b.position.set(x, s * 0.6, z); b.scale.set(s, s * 0.75, s);
        cena.add(b);
      }
    }
    painel.replaceChildren();
  }

  function faixa(d1, d2, y, corDe) {
    const pos = [], cores = [], idx = [];
    const A = pista.amostras;
    for (let i = 0; i <= N; i++) {
      const a = A[i % N];
      pos.push(a.x + a.nx * d1, y, a.z + a.nz * d1, a.x + a.nx * d2, y, a.z + a.nz * d2);
      const c = corDe(i);
      cores.push(...c, ...c);
      if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  }

  function distanciaPista(x, z) {
    let melhor = Infinity;
    for (let i = 0; i < N; i += 4) {
      const a = pista.amostras[i];
      const d = (a.x - x) ** 2 + (a.z - z) ** 2;
      if (d < melhor) melhor = d;
    }
    return Math.sqrt(melhor);
  }

  function acharIdx(x, z, idx0) {
    const A = pista.amostras;
    let melhor = Infinity, melhorI = idx0;
    const busca = (de, ate) => {
      for (let k = de; k <= ate; k++) {
        const i = ((k % N) + N) % N;
        const d = (A[i].x - x) ** 2 + (A[i].z - z) ** 2;
        if (d < melhor) { melhor = d; melhorI = i; }
      }
    };
    busca(idx0 - 40, idx0 + 40);
    if (melhor > 40 * 40) busca(0, N - 1);
    const a = A[melhorI];
    const lateral = (x - a.x) * a.nx + (z - a.z) * a.nz;
    return { idx: melhorI, dist: Math.sqrt(melhor), lateral };
  }

  // ---------- Karts ----------
  function rotuloNome(nome, corHex) {
    const tex = texturaCanvas(256, 64, (g, w, h) => {
      g.font = 'bold 34px Nunito, sans-serif';
      const larg = Math.min(w - 8, g.measureText(nome).width + 30);
      g.fillStyle = 'rgba(0,0,0,0.6)';
      g.beginPath(); g.roundRect((w - larg) / 2, 6, larg, 50, 20); g.fill();
      g.fillStyle = corHex; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(nome, w / 2, 33);
    });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
    s.scale.set(4, 1, 1);
    s.position.y = 3.7;
    return s;
  }

  function criarKart(nome, corHex) {
    const grupo = new THREE.Group();
    const corpo = new THREE.Group();
    const matCor = new THREE.MeshLambertMaterial({ color: corHex });
    const matPreto = new THREE.MeshLambertMaterial({ color: '#1a1a1a' });
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, 3.6), matCor);
    base.position.y = 0.6;
    const bico = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.4, 1.2), matCor);
    bico.position.set(0, 0.7, 2.1);
    const banco = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.9, 0.5), matPreto);
    banco.position.set(0, 1.2, -0.9);
    const aerofolio = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.15, 0.7), matPreto);
    aerofolio.position.set(0, 1.5, -1.9);
    corpo.add(base, bico, banco, aerofolio);
    const geoRoda = new THREE.CylinderGeometry(0.5, 0.5, 0.45, 12);
    for (const [x, z] of [[-1.3, 1.25], [1.3, 1.25], [-1.3, -1.25], [1.3, -1.25]]) {
      const r = new THREE.Mesh(geoRoda, matPreto);
      r.rotation.z = Math.PI / 2;
      r.position.set(x, 0.5, z);
      corpo.add(r);
    }
    // cabeça "bobble" com a foto de perfil
    const av = imagemAvatar(nome);
    const tex = new THREE.CanvasTexture(av.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    av.pronto.then(() => { tex.needsUpdate = true; });
    const cabeca = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex }));
    cabeca.scale.set(1.9, 1.9, 1);
    cabeca.position.set(0, 2.1, -0.6);
    corpo.add(cabeca);
    grupo.add(corpo);
    grupo.add(rotuloNome(nome, corHex));
    cena.add(grupo);
    return { grupo, corpo, cabeca };
  }

  function posicaoLargada(k) {
    const fila = Math.floor(k / 2);
    const i = (N - 10 - fila * 8 + N) % N;
    const a = pista.amostras[i];
    const lado = k % 2 ? -3.8 : 3.8;
    return { x: a.x + a.nx * lado, z: a.z + a.nz * lado, a: Math.atan2(a.tx, a.tz), idx: i };
  }

  function prepararMeuKart() {
    const eu_ = e.corredores.find((c) => c.id === eu);
    if (!eu_) return;
    if (meu && meu.cor !== eu_.cor) { cena.remove(meu.malha.grupo); meu = null; }
    if (!meu) meu = { malha: criarKart(meuNome, eu_.cor), cor: eu_.cor };
    const p = posicaoLargada(Math.max(0, eu_.largada));
    Object.assign(meu, {
      x: p.x, z: p.z, a: p.a, v: 0, idx: p.idx, volta: 0, checkpoint: false, item: null,
      turboAte: 0, rodandoAte: 0, terminou: false, giro: 0, dist: 0, lateral: 0,
    });
    for (const c of caixas) { c.voltaEm = 0; c.malha.visible = true; }
  }

  // ---------- Estado do servidor ----------
  function atualizar(estado) {
    const faseAntes = e && e.fase;
    e = estado;
    if (!THREE || !pista) return;
    // karts dos outros
    const ids = new Set(e.corredores.map((c) => c.id));
    for (const [id, r] of remotos) {
      if (!ids.has(id) || id === eu) { cena.remove(r.grupo); remotos.delete(id); }
    }
    for (const c of e.corredores) {
      if (c.id === eu || remotos.has(c.id)) continue;
      const k = criarKart(c.nome, c.cor);
      const p = posicaoLargada(Math.max(0, c.largada));
      k.grupo.position.set(p.x, 0, p.z);
      k.grupo.rotation.y = p.a;
      remotos.set(c.id, { ...k, nome: c.nome, alvo: { x: p.x, z: p.z, a: p.a }, l: 0, i: p.idx, c: false, s: false });
    }
    if (e.fase === 'contagem' && faseAntes !== 'contagem') {
      for (const c of e.corredores) {
        const r = remotos.get(c.id);
        if (!r) continue;
        const p = posicaoLargada(Math.max(0, c.largada));
        r.alvo = { x: p.x, z: p.z, a: p.a }; r.l = 0; r.i = p.idx; r.c = false;
        r.grupo.position.set(p.x, 0, p.z);
      }
      if (e.souCorredor) prepararMeuKart();
    }
    if (!e.souCorredor && meu) { cena.remove(meu.malha.grupo); meu = null; }
    if (e.souCorredor && !meu) prepararMeuKart();
    // gosmas
    const gIds = new Set(e.gosmas.map((g) => g.id));
    for (const [id, g] of gosmas) if (!gIds.has(id)) { cena.remove(g.malha); gosmas.delete(id); }
    for (const g of e.gosmas) if (!gosmas.has(g.id)) adicionarGosma(g);
    desenharPainel();
  }

  function evento(nome, d) {
    if (!THREE || !pista) return;
    if (nome === 'kart-gosma') adicionarGosma(d);
    if (nome === 'kart-gosma-fim') {
      const g = gosmas.get(d.id);
      if (g) { cena.remove(g.malha); gosmas.delete(d.id); }
    }
  }

  function posRemota(p) {
    const r = remotos.get(p.id);
    if (!r) return;
    r.alvo = { x: p.x, z: p.z, a: p.a };
    r.l = p.l; r.i = p.i; r.c = p.c; r.s = p.s; r.v = p.v;
    r.visto = performance.now();
  }

  function adicionarGosma(g) {
    if (gosmas.has(g.id)) return;
    const malha = new THREE.Mesh(
      new THREE.CircleGeometry(1.9, 20),
      new THREE.MeshLambertMaterial({ color: '#7fdc1f', emissive: '#3a8a0c', transparent: true, opacity: 0.92 }),
    );
    malha.rotation.x = -Math.PI / 2;
    malha.position.set(g.x, 0.09, g.z);
    cena.add(malha);
    gosmas.set(g.id, { ...g, malha, criada: performance.now() });
  }

  // ---------- Painel (lobby / resultado) ----------
  function desenharPainel() {
    painel.replaceChildren();
    painel.hidden = !(e.fase === 'lobby' || e.fase === 'fim');
    if (painel.hidden) return;
    const caixa = criarEl('div', 'kart-caixa');
    if (e.fase === 'fim') {
      caixa.append(criarEl('h3', 'titulo-gosma', '🏁 Resultado'));
      const tab = criarEl('ol', 'kart-resultado');
      e.chegadas.forEach((c, i) => {
        const li = criarEl('li', i === 0 ? 'primeiro' : '');
        li.append(criarEl('b', '', ['🥇', '🥈', '🥉'][i] || i + 1 + 'º'), elAvatar(c.nome, 32), textoSpan(c.nome), criarEl('span', 'kart-t', formatarTempo(c.tempo)));
        tab.append(li);
      });
      e.corredores.filter((c) => !e.chegadas.some((x) => x.id === c.id)).forEach((c) => {
        const li = criarEl('li', 'nao-terminou');
        li.append(criarEl('b', '', '—'), elAvatar(c.nome, 32), textoSpan(c.nome), criarEl('span', 'kart-t', 'não terminou'));
        tab.append(li);
      });
      caixa.append(tab);
      const bt = criarEl('button', 'primario', '🏎️ Nova corrida');
      bt.type = 'button';
      bt.onclick = () => acaoJogo('novo');
      caixa.append(bt);
    } else {
      caixa.append(criarEl('h3', 'titulo-gosma', '🏎️ Bola Kart'));
      caixa.append(criarEl('p', 'sub', `Corrida de ${e.voltas} voltas. Pegue as caixas "?" para ganhar turbo ⚡ ou gosma 🟢 (jogue atrás de você para os outros escorregarem).`));
      const lista = criarEl('ul', 'kart-pilotos');
      e.corredores.forEach((c) => {
        const li = criarEl('li');
        const bolinha = criarEl('span', 'kart-cor');
        bolinha.style.background = c.cor;
        li.append(bolinha, elAvatar(c.nome, 32), textoSpan(c.nome + (c.id === eu ? ' (você)' : '')));
        lista.append(li);
      });
      if (!e.corredores.length) lista.append(criarEl('li', 'vazio', 'Ninguém entrou ainda'));
      caixa.append(criarEl('div', 'det-rotulo', 'Pilotos'), lista);
      const botoes = criarEl('div', 'kart-botoes');
      const entrar = criarEl('button', e.souCorredor ? 'secundario' : 'primario', e.souCorredor ? 'Sair da corrida' : '🙋 Entrar na corrida');
      entrar.type = 'button';
      entrar.onclick = () => acaoJogo(e.souCorredor ? 'sair' : 'entrar');
      const comecar = criarEl('button', 'primario', '🚦 Começar corrida');
      comecar.type = 'button';
      comecar.onclick = () => acaoJogo('comecar');
      botoes.append(entrar, comecar);
      caixa.append(botoes);
      caixa.append(criarEl('p', 'kart-controles', '↑/W acelera · ↓/S freia e dá ré · ←→/AD vira · Espaço usa item · R volta para a pista'));
    }
    painel.append(caixa);
  }

  function formatarTempo(ms) {
    const s = Math.max(0, ms) / 1000;
    return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
  }

  // ---------- Itens ----------
  function usarItem() {
    if (!meu || !meu.item || meu.terminou || !podeDirigir()) return;
    if (meu.item === 'turbo') {
      meu.turboAte = performance.now() + 1900;
      avisoCentro('⚡ TURBO!', 900);
    } else {
      acaoJogo('gosma', { x: meu.x - Math.sin(meu.a) * 4, z: meu.z - Math.cos(meu.a) * 4 });
    }
    meu.item = null;
  }

  function voltarParaPista() {
    if (!meu || !podeDirigir()) return;
    const a = pista.amostras[meu.idx];
    meu.x = a.x; meu.z = a.z; meu.a = Math.atan2(a.tx, a.tz); meu.v = 0;
  }

  function avisoCentro(texto, ms) {
    mensagem = { texto, ate: performance.now() + ms };
  }

  const podeDirigir = () => e && e.fase === 'corrida' && agoraServidor() >= e.inicio;

  // ---------- Física do meu kart ----------
  function fisica(dt, agora) {
    const m = meu;
    const dirigir = podeDirigir() && !m.terminou;
    const rodando = agora < m.rodandoAte;
    const turbo = agora < m.turboAte;
    const naPista = m.dist < LARGURA / 2 + 1.6;
    let max = turbo ? VEL_TURBO : naPista ? VEL_MAX : VEL_FORA;
    const acel = dirigir && !rodando && teclas.cima;
    const freio = dirigir && !rodando && teclas.baixo;
    if (turbo) m.v += 60 * dt;
    else if (acel) m.v += (m.v < 0 ? 40 : 26) * dt;
    else if (freio) m.v -= (m.v > 0 ? 45 : 16) * dt;
    else m.v -= Math.sign(m.v) * Math.min(Math.abs(m.v), 11 * dt);
    if (m.terminou) max = 12;
    if (m.v > max) m.v = Math.max(max, m.v - 55 * dt);
    if (m.v < -VEL_RE) m.v = -VEL_RE;
    if (rodando) {
      m.giro += 14 * dt;
      m.v *= 1 - 2.5 * dt;
    } else {
      m.giro = 0;
      const virar = dirigir ? (teclas.esq ? 1 : 0) - (teclas.dir ? 1 : 0) : 0;
      const fator = Math.max(-1, Math.min(1, m.v / 12));
      m.a += virar * 2.1 * dt * fator;
    }
    m.x += Math.sin(m.a) * m.v * dt;
    m.z += Math.cos(m.a) * m.v * dt;

    // posição na pista, voltas
    const antes = m.idx;
    const achado = acharIdx(m.x, m.z, m.idx);
    m.idx = achado.idx; m.dist = achado.dist; m.lateral = achado.lateral;
    const limite = LARGURA / 2 + 16; // parede invisível longe da pista
    if (achado.dist > limite) {
      const a = pista.amostras[m.idx];
      const s = Math.sign(achado.lateral);
      m.x = a.x + a.nx * s * limite; m.z = a.z + a.nz * s * limite;
      m.v *= 0.6;
    }
    if (m.idx > N * 0.45 && m.idx < N * 0.55) m.checkpoint = true;
    if (antes > N * 0.85 && m.idx < N * 0.15) {
      if (m.checkpoint && !m.terminou) {
        m.volta++;
        m.checkpoint = false;
        if (m.volta >= e.voltas) {
          m.terminou = true;
          acaoJogo('chegou');
          avisoCentro('🏁 CHEGOU!', 3000);
        } else if (m.volta === e.voltas - 1) {
          avisoCentro('ÚLTIMA VOLTA!', 1800);
        } else {
          avisoCentro(`Volta ${m.volta + 1}/${e.voltas}`, 1300);
        }
      }
    } else if (antes < N * 0.15 && m.idx > N * 0.85) {
      m.checkpoint = false; // passou a linha de ré
    }

    // turbos no chão
    for (const t of turbos) if ((t.x - m.x) ** 2 + (t.z - m.z) ** 2 < 3.6 ** 2 && dirigir) m.turboAte = Math.max(m.turboAte, agora + 1100);
    // caixas
    for (const c of caixas) {
      if (c.voltaEm > agora) continue;
      if (!c.malha.visible) c.malha.visible = true;
      if ((c.x - m.x) ** 2 + (c.z - m.z) ** 2 < 2.6 ** 2) {
        c.voltaEm = agora + 5000;
        c.malha.visible = false;
        if (!m.item && dirigir) {
          m.item = Math.random() < 0.55 ? 'turbo' : 'gosma';
          avisoCentro(m.item === 'turbo' ? 'Pegou ⚡ TURBO' : 'Pegou 🟢 GOSMA', 1000);
        }
      }
    }
    // gosmas
    for (const [id, g] of gosmas) {
      if (g.dono === eu && agora - g.criada < 1500) continue;
      if ((g.x - m.x) ** 2 + (g.z - m.z) ** 2 < 2.4 ** 2 && !rodando) {
        m.rodandoAte = agora + 1200;
        m.v *= 0.35;
        acaoJogo('pisou', { id });
        cena.remove(g.malha);
        gosmas.delete(id);
        avisoCentro('🤢 ESCORREGOU NA GOSMA!', 1200);
      }
    }
    // batida nos outros karts
    for (const r of remotos.values()) {
      const dx = m.x - r.grupo.position.x, dz = m.z - r.grupo.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.01 && d < 2.8) {
        m.x += (dx / d) * (2.8 - d);
        m.z += (dz / d) * (2.8 - d);
        m.v *= 0.85;
      }
    }
  }

  function progresso(volta, idx, checkpoint) {
    return volta * N + (idx > N * 0.85 && !checkpoint ? idx - N : idx);
  }

  // ---------- Loop ----------
  function quadro(agora) {
    raf = requestAnimationFrame(quadro);
    if (!renderer || !e) return;
    const dt = Math.min(0.05, (agora - ultimoT) / 1000);
    ultimoT = agora;

    if (meu && (e.fase === 'contagem' || e.fase === 'corrida')) fisica(dt, agora);
    if (meu) {
      meu.malha.grupo.position.set(meu.x, 0, meu.z);
      meu.malha.grupo.rotation.y = meu.a + meu.giro;
      meu.malha.cabeca.position.y = 2.1 + Math.sin(agora / 90) * 0.06 * Math.min(1, Math.abs(meu.v) / 10);
      meu.malha.cabeca.position.x = Math.sin(agora / 130) * 0.08 * Math.min(1, Math.abs(meu.v) / 10);
      if (agora - ultimoEnvio > 66 && (e.fase === 'contagem' || e.fase === 'corrida')) {
        ultimoEnvio = agora;
        socket.volatile.emit('kart-pos', { x: meu.x, z: meu.z, a: meu.a + meu.giro, v: meu.v, l: meu.volta, i: meu.idx, c: meu.checkpoint, s: agora < meu.rodandoAte });
      }
    }
    const k = 1 - Math.exp(-12 * dt);
    for (const r of remotos.values()) {
      const p = r.grupo.position;
      p.x += (r.alvo.x - p.x) * k;
      p.z += (r.alvo.z - p.z) * k;
      let da = r.alvo.a - r.grupo.rotation.y;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      r.grupo.rotation.y += da * k;
      r.cabeca.position.y = 2.1 + Math.sin(agora / 90 + p.x) * 0.06;
    }
    for (const c of caixas) {
      c.malha.rotation.y += dt * 1.6;
      c.malha.rotation.x += dt * 0.7;
      c.malha.position.y = 1.4 + Math.sin(agora / 300 + c.x) * 0.25;
      if (!c.malha.visible && c.voltaEm <= agora) c.malha.visible = true;
    }
    posicionarCamera(dt, agora);
    renderer.render(cena, camera);
    desenharHud(agora);
    desenharMinimapa();
  }

  function posicionarCamera(dt, agora) {
    let alvo = null;
    if (meu) alvo = { x: meu.x, z: meu.z, a: meu.a };
    else {
      // espectador: segue quem está na frente
      let melhor = -Infinity;
      for (const r of remotos.values()) {
        const pr = progresso(r.l, r.i, r.c);
        if (pr > melhor) { melhor = pr; alvo = { x: r.grupo.position.x, z: r.grupo.position.z, a: r.grupo.rotation.y }; }
      }
    }
    if (!alvo || e.fase === 'lobby') {
      // câmera passeando pela pista
      const i = Math.floor((agora / 60) % N);
      const a = pista.amostras[i];
      const b = pista.amostras[(i + 25) % N];
      camera.position.lerp(new THREE.Vector3(a.x + a.nx * 22, 14, a.z + a.nz * 22), 1 - Math.exp(-2 * dt));
      camera.lookAt(b.x, 0, b.z);
      return;
    }
    const dist = 9.5, alt = 4.2;
    const desejada = new THREE.Vector3(alvo.x - Math.sin(alvo.a) * dist, alt, alvo.z - Math.cos(alvo.a) * dist);
    camera.position.lerp(desejada, 1 - Math.exp(-7 * dt));
    camera.lookAt(alvo.x + Math.sin(alvo.a) * 5, 1.2, alvo.z + Math.cos(alvo.a) * 5);
    const turbo = meu && agora < meu.turboAte;
    const fov = turbo ? 80 : 68;
    if (Math.abs(camera.fov - fov) > 0.2) { camera.fov += (fov - camera.fov) * (1 - Math.exp(-5 * dt)); camera.updateProjectionMatrix(); }
  }

  function minhaPosicao() {
    const lista = e.corredores.map((c) => {
      const chegada = e.chegadas.findIndex((x) => x.id === c.id);
      let pr;
      if (c.id === eu && meu) pr = progresso(meu.volta, meu.idx, meu.checkpoint);
      else { const r = remotos.get(c.id); pr = r ? progresso(r.l, r.i, r.c) : -N; }
      return { id: c.id, pr: chegada >= 0 ? 1e9 - chegada : pr };
    }).sort((a, b) => b.pr - a.pr);
    return { pos: lista.findIndex((x) => x.id === eu) + 1, total: lista.length };
  }

  function desenharHud(agora) {
    const correndo = e.fase === 'contagem' || e.fase === 'corrida';
    hud.hidden = !correndo;
    minimapa.hidden = !correndo;
    let texto = '';
    if (e.fase === 'contagem' || (e.fase === 'corrida' && agoraServidor() < e.inicio + 900)) {
      const falta = e.inicio - agoraServidor();
      texto = falta > 3000 ? 'Prepare-se!' : falta > 0 ? String(Math.ceil(falta / 1000)) : 'JÁ!';
      centro.className = 'kart-centro contagem' + (falta <= 0 ? ' ja' : '');
    } else if (mensagem.ate > agora) {
      texto = mensagem.texto;
      centro.className = 'kart-centro mensagem';
    } else if (e.fase === 'corrida' && !meu) {
      texto = '👀 Assistindo';
      centro.className = 'kart-centro assistindo';
    }
    centro.textContent = texto;
    centro.hidden = !texto || !correndo;
    if (!correndo) return;
    const tempo = e.fase === 'corrida' ? agoraServidor() - e.inicio : 0;
    hud.querySelector('.kart-tempo').textContent = '⏱ ' + formatarTempo(tempo);
    if (meu) {
      const { pos, total } = minhaPosicao();
      hud.querySelector('.kart-volta').textContent = `Volta ${Math.min(meu.volta + 1, e.voltas)}/${e.voltas}`;
      hud.querySelector('.kart-pos').textContent = meu.terminou ? '🏁 Terminou!' : `${pos}º de ${total}`;
      hud.querySelector('.kart-vel').textContent = `${Math.round(Math.abs(meu.v) * 3.6)} km/h`;
      const item = hud.querySelector('.kart-item');
      item.hidden = false;
      item.classList.toggle('tem', !!meu.item);
      hud.querySelector('.kart-item-icone').textContent = meu.item === 'turbo' ? '⚡' : meu.item === 'gosma' ? '🟢' : '';
      hud.querySelector('.kart-item-nome').textContent = meu.item ? 'Espaço para usar' : '';
    } else {
      hud.querySelector('.kart-volta').textContent = '';
      hud.querySelector('.kart-pos').textContent = '';
      hud.querySelector('.kart-vel').textContent = '';
      hud.querySelector('.kart-item').hidden = true;
    }
  }

  let mmCache = null;
  function desenharMinimapa() {
    if (minimapa.hidden) return;
    const A = pista.amostras;
    if (!mmCache) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const a of A) { minX = Math.min(minX, a.x); maxX = Math.max(maxX, a.x); minZ = Math.min(minZ, a.z); maxZ = Math.max(maxZ, a.z); }
      const s = Math.min((minimapa.width - 24) / (maxX - minX), (minimapa.height - 24) / (maxZ - minZ));
      mmCache = { s, ox: 12 - minX * s + (minimapa.width - 24 - (maxX - minX) * s) / 2, oz: 12 - minZ * s + (minimapa.height - 24 - (maxZ - minZ) * s) / 2 };
    }
    const { s, ox, oz } = mmCache;
    const P = (x, z) => [ox + x * s, oz + z * s];
    mm.clearRect(0, 0, minimapa.width, minimapa.height);
    mm.lineJoin = 'round';
    mm.strokeStyle = 'rgba(0,0,0,0.6)'; mm.lineWidth = 9;
    mm.beginPath(); A.forEach((a, i) => { const [x, y] = P(a.x, a.z); i ? mm.lineTo(x, y) : mm.moveTo(x, y); }); mm.closePath(); mm.stroke();
    mm.strokeStyle = '#7a7486'; mm.lineWidth = 5; mm.stroke();
    const [lx, ly] = P(A[0].x, A[0].z);
    mm.fillStyle = '#fff'; mm.fillRect(lx - 3, ly - 3, 6, 6);
    for (const [id, r] of remotos) {
      const c = e.corredores.find((x) => x.id === id);
      const [x, y] = P(r.grupo.position.x, r.grupo.position.z);
      mm.fillStyle = c ? c.cor : '#fff';
      mm.beginPath(); mm.arc(x, y, 4.5, 0, Math.PI * 2); mm.fill();
    }
    if (meu) {
      const [x, y] = P(meu.x, meu.z);
      mm.fillStyle = meu.cor; mm.strokeStyle = '#fff'; mm.lineWidth = 2;
      mm.beginPath(); mm.arc(x, y, 6, 0, Math.PI * 2); mm.fill(); mm.stroke();
    }
  }

  return { titulo: '🏎️ Bola Kart', montar, atualizar, evento, posRemota, desmontar };
})();
