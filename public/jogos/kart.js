'use strict';
// BOLA KART — corrida 3D no navegador (usa three.js, que vem na pasta public/vendor).
// Cada um pilota o próprio kart no seu navegador e manda a posição para os outros.
// Os bots, as bolas de meleca e a bomba de chulé são calculados pelo servidor.

MODULOS_JOGO.kart = (() => {
  const PK = window.PISTAS_KART;
  const VEL_MAX = 33, VEL_TURBO = 48, VEL_FORA = 14, VEL_RE = 10;
  const ITENS = {
    turbo: { nome: 'Turbo', icone: 'zap', desc: 'Uma arrancada.' },
    turbo3: { nome: 'Turbo triplo', icone: 'zap', desc: 'Três arrancadas.' },
    gosma: { nome: 'Poça de gosma', icone: 'blob', desc: 'Larga atrás de você. Quem passar, roda.' },
    meleca: { nome: 'Bola de meleca', icone: 'meleca', desc: 'Atira para frente e persegue quem estiver perto.' },
    escudo: { nome: 'Bolha protetora', icone: 'shield', desc: 'Te protege de um ataque por 8 segundos.' },
    pum: { nome: 'Pum fedorento', icone: 'fedor', desc: 'Nuvem verde: quem estiver perto fica tonto e lento.' },
    chule: { nome: 'Bomba de chulé', icone: 'bomb', desc: 'Cai em cima de quem está em 1º lugar.' },
  };
  const LISTA_ITENS = Object.keys(ITENS);
  const OFFSETS_CAIXA = [-5, 0, 5];

  let THREE = null;
  let raiz, palco, hud, painel, centro, minimapa, mm, alerta, tela;
  let renderer = null, cena, camera, observador, raf = null, hemi;
  let e = null, pista = null, pistaId = null, grupoPista = null, meu = null;
  const remotos = new Map();   // id -> kart dos outros (pessoas e bots)
  const perigos = new Map();   // id -> poça de gosma / nuvem de pum
  const projeteis = new Map(); // id -> bola de meleca
  let efeitos = [];            // explosões e respingos
  let caixas = [], malhaCaixas = null, molde = null;
  let turbos = [];
  const teclas = {};
  let ultimoEnvio = 0, ultimoT = 0, mensagem = { texto: '', ate: 0, classe: '' };
  let montado = false, motor = null, chule = null, ultimoSegundo = null, tremor = 0, ultimoRank = 0;
  let texFaisca = null, itemDesenhado = '', mmCache = null, fovBase = 68, aVista = true;
  const cacheBotsUrl = new Map();
  const toque = soDedo; // celular e tablet: controles na tela (o kart acelera sozinho)
  let eixo = null, controles = null, leve = 1, quadrosLentos = 0, ultimoHud = 0;
  let hz = 60, marcas = [], pulados = 0, geoCor = null, geoPreto = null, mmFundo = null;
  const desenhosPista = new Map();

  // ---------- Montagem ----------
  function montar(el) {
    montado = true;
    marcas = []; pulados = quadrosLentos = 0;
    if (!toque) leve = 1;
    raiz = criarEl('div', 'kart');
    palco = criarEl('div', 'kart-palco');
    hud = criarEl('div', 'kart-hud');
    hud.innerHTML = `
      <div class="kart-hud-esq">
        <div class="kart-pos"></div>
        <div class="kart-volta"></div>
        <div class="kart-tempo"></div>
        <div class="kart-melhor"></div>
        <div class="kart-vel"></div>
      </div>
      <div class="kart-item"><div class="kart-item-caixa"></div><small class="kart-item-nome"></small></div>
      <ol class="kart-rank"></ol>
      <div class="kart-ajuda">${toque ? 'Arraste o dedo no lado esquerdo para virar. Nas curvas, segure <b>Derrapar</b> e solte para ganhar turbo.' : `W/↑ acelera · S/↓ freia · A D/← → vira · <b>Shift</b> derrapa (solte para ganhar turbo) · <b>Espaço</b> usa o item · R volta para a pista`}</div>`;
    centro = criarEl('div', 'kart-centro');
    alerta = criarEl('div', 'kart-alerta');
    alerta.hidden = true;
    tela = criarEl('div', 'kart-tela');
    minimapa = criarEl('canvas', 'kart-minimapa');
    minimapa.width = 240; minimapa.height = 190;
    mm = minimapa.getContext('2d');
    painel = criarEl('div', 'kart-painel');
    painel.append(criarEl('div', 'kart-carregando', 'Carregando a pista...'));
    raiz.append(palco, tela, hud, centro, alerta, minimapa, painel);
    el.append(raiz);
    if (toque) montarControles();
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
    pararMotor();
    modoCorrida(false);
    controles = null;
    if (observador) observador.disconnect();
    if (renderer) { renderer.dispose(); if (renderer.forceContextLoss) renderer.forceContextLoss(); }
    renderer = null; remotos.clear(); perigos.clear(); projeteis.clear(); efeitos = []; meu = null; pista = null; pistaId = null; e = null; chule = null;
  }

  // ---------- Teclado ----------
  const MAPA = {
    ArrowUp: 'cima', KeyW: 'cima', ArrowDown: 'baixo', KeyS: 'baixo', ArrowLeft: 'esq', KeyA: 'esq', ArrowRight: 'dir', KeyD: 'dir',
    Space: 'item', KeyE: 'item', KeyR: 'reset', ShiftLeft: 'drift', ShiftRight: 'drift', KeyK: 'drift',
  };
  function jogoVisivel() { return !$('#area-jogo').hidden && (!window.Cel?.ativo || Cel.tela() === 'call'); }
  function teclaDown(ev) {
    const t = ev.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    const acao = MAPA[ev.code];
    if (!acao || !jogoVisivel()) return;
    if (!e || (e.fase !== 'corrida' && e.fase !== 'contagem')) return;
    ev.preventDefault();
    if (acao === 'item' && !teclas.item) usarItem();
    if (acao === 'reset' && !teclas.reset) voltarParaPista();
    teclas[acao] = true;
  }
  function teclaUp(ev) {
    const acao = MAPA[ev.code];
    if (acao) teclas[acao] = false;
  }
  function soltarTeclas() { for (const k in teclas) teclas[k] = false; eixo = null; }

  // ---------- Controles na tela (celular) ----------
  // Lado esquerdo: arraste para virar (quanto mais longe, mais vira). Lado direito: derrapar, item e freio.
  function montarControles() {
    controles = criarEl('div', 'kart-toque');
    const volante = criarEl('div', 'kart-volante');
    const bola = criarEl('i', 'kart-volante-bola');
    volante.append(bola);
    let dedo = null, x0 = 0;
    const ALCANCE = 58;
    const mexer = (ev) => {
      const d = Math.max(-1, Math.min(1, (ev.clientX - x0) / ALCANCE));
      eixo = Math.abs(d) < 0.12 ? 0 : -d; // para a esquerda é positivo, como nas teclas
      bola.style.transform = `translate(${d * ALCANCE}px, 0)`;
    };
    volante.addEventListener('pointerdown', (ev) => {
      if (dedo !== null) return;
      dedo = ev.pointerId;
      try { volante.setPointerCapture(dedo); } catch { /* ok */ }
      const r = volante.getBoundingClientRect();
      x0 = Math.max(r.left + ALCANCE + 24, Math.min(r.right - ALCANCE - 24, ev.clientX)); // o centro nasce embaixo do dedo
      volante.style.setProperty('--x', x0 - r.left + 'px');
      volante.style.setProperty('--y', Math.max(40, Math.min(r.height - 40, ev.clientY - r.top)) + 'px');
      volante.classList.add('usando');
      mexer(ev);
    });
    volante.addEventListener('pointermove', (ev) => { if (ev.pointerId === dedo) mexer(ev); });
    const largar = (ev) => { if (ev.pointerId !== dedo) return; dedo = null; eixo = null; volante.classList.remove('usando'); bola.style.transform = ''; };
    volante.addEventListener('pointerup', largar);
    volante.addEventListener('pointercancel', largar);
    const segurar = (classe, acao, ic, texto) => {
      const b = botaoIcone(ic, '', 'kart-bt ' + classe, texto);
      b.append(textoSpan(texto));
      b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); try { b.setPointerCapture(ev.pointerId); } catch { /* ok */ } teclas[acao] = true; b.classList.add('apertado'); });
      for (const nome of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(nome, () => { teclas[acao] = false; b.classList.remove('apertado'); });
      return b;
    };
    const voltar = botaoIcone('rotate-ccw', '', 'kart-bt voltar', 'Voltar para a pista');
    voltar.addEventListener('click', () => { if (podeDirigir()) voltarParaPista(); });
    controles.append(volante, segurar('drift', 'drift', 'wind', 'Derrapar'), segurar('freio', 'baixo', 'hand', 'Freio'), voltar);
    controles.addEventListener('contextmenu', (ev) => ev.preventDefault());
    raiz.append(controles);
    // o quadradinho do item é o próprio botão
    const item = hud.querySelector('.kart-item');
    item.addEventListener('pointerdown', (ev) => { ev.preventDefault(); if (meu && meu.item && podeDirigir()) { usarItem(); navigator.vibrate?.(15); } });
  }
  let naCorrida = false;
  function modoCorrida(ligar) {
    if (naCorrida === ligar) return;
    naCorrida = ligar;
    window.Cel?.soJogo(ligar);
  }
  // aparelho fraco (celular ou computador sem placa de vídeo): se os quadros demoram, desenha com menos pontos em vez de travar
  function medirPeso(dt) {
    if (dt <= 0) return;
    quadrosLentos = Math.max(0, quadrosLentos + (dt > (toque ? 1 / 32 : 1 / 42) ? 1 : -0.5));
    if (quadrosLentos > (toque ? 45 : 70) && leve > 0.55) { quadrosLentos = 0; leve = Math.max(0.55, leve * 0.78); renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5) * leve); redimensionar(); }
  }
  // Quantas voltas do monitor cada quadro ocupa. Num monitor de 144 Hz, desenhar 72 já fica liso e a placa de vídeo
  // trabalha a metade (sobra para a call e para a tela que você transmite). Sem corrida, uns 30 por segundo bastam.
  function medirMonitor(agora) {
    marcas.push(agora);
    if (marcas.length < 45) return;
    const passos = marcas.slice(1).map((t, i) => t - marcas[i]).sort((a, b) => a - b);
    hz = 1000 / Math.max(2, passos[passos.length >> 2]); // (o ritmo dos quadros que não atrasaram)
    marcas = [];
  }
  const voltasPorQuadro = (correndo) => Math.max(1, Math.round(hz / (correndo ? 75 : 30)));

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
    camera = new THREE.PerspectiveCamera(68, 1, 0.5, 900);
    hemi = new THREE.HemisphereLight('#ffffff', '#333333', 1.1);
    cena.add(hemi);
    const sol = new THREE.DirectionalLight('#ffffff', 1.1);
    sol.position.set(80, 160, 60);
    cena.add(sol);
    texFaisca = texturaCanvas(32, 32, (g) => {
      const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.35, 'rgba(255,255,255,0.8)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    });
    construirPista((e && e.pista) || 'pantano');
    observador = new ResizeObserver(redimensionar);
    observador.observe(palco);
    redimensionar();
    ultimoT = performance.now();
    raf = requestAnimationFrame(quadro);
    painel.replaceChildren();
    if (e) atualizar(e);
  }

  function redimensionar() {
    if (!renderer) return;
    const w = palco.clientWidth || 1, h = palco.clientHeight || 1;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    // tela em pé: abre mais a visão na vertical, senão a pista some dos lados
    fovBase = w >= h ? 68 : Math.min(94, (2 * Math.atan(Math.tan(Math.PI / 5.6) / camera.aspect) * 180) / Math.PI);
    camera.fov = fovBase;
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

  function descartar(obj) {
    obj.traverse((o) => {
      if (o.geometry && !o.geometry.userData.deTodos) o.geometry.dispose();
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) {
        if (m.map && m.map !== texFaisca) m.map.dispose();
        m.dispose();
      }
    });
  }

  // ---------- Pista ----------
  function construirPista(id) {
    if (grupoPista) { cena.remove(grupoPista); descartar(grupoPista); }
    for (const p of perigos.values()) cena.remove(p.malha);
    perigos.clear();
    pistaId = id;
    pista = PK.montarPista(id);
    mmCache = mmFundo = null;
    const tema = pista.def.tema;
    const N = pista.N, L = pista.largura, A = pista.amostras;
    grupoPista = new THREE.Group();
    cena.add(grupoPista);
    cena.background = new THREE.Color(tema.ceu);
    cena.fog = new THREE.Fog(tema.ceu, tema.neblina[0], tema.neblina[1]);
    hemi.color.set(tema.luzCeu);
    hemi.groundColor.set(tema.luzChao);

    // chão com manchas
    const chao = new THREE.Mesh(
      new THREE.PlaneGeometry(1800, 1800),
      new THREE.MeshLambertMaterial({ map: texturaCanvas(256, 256, (g, w, h) => {
        g.fillStyle = tema.chao; g.fillRect(0, 0, w, h);
        for (let k = 0; k < 150; k++) {
          g.fillStyle = tema.manchas[k % 2];
          g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 3 + Math.random() * 18, 2 + Math.random() * 12, Math.random() * 3, 0, Math.PI * 2); g.fill();
        }
      }, [70, 70]) }),
    );
    chao.rotation.x = -Math.PI / 2;
    chao.position.y = -0.05;
    grupoPista.add(chao);

    // asfalto, zebras e linha do meio
    grupoPista.add(faixa(-L / 2, L / 2, 0.02, () => tema.asfalto));
    const zebra = (i) => (Math.floor(i / 5) % 2 ? tema.zebra[0] : tema.zebra[1]);
    grupoPista.add(faixa(L / 2, L / 2 + 1.6, 0.04, zebra));
    grupoPista.add(faixa(-L / 2 - 1.6, -L / 2, 0.04, zebra));
    grupoPista.add(faixa(-0.25, 0.25, 0.03, (i) => (Math.floor(i / 4) % 2 ? tema.asfalto : tema.meio)));

    // linha de chegada xadrez + pórtico
    const a0 = A[0];
    const chegada = new THREE.Mesh(
      new THREE.PlaneGeometry(L, 3),
      new THREE.MeshBasicMaterial({ map: texturaCanvas(160, 32, (g) => {
        for (let x = 0; x < 20; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); }
      }) }),
    );
    chegada.rotation.x = -Math.PI / 2;
    chegada.rotation.z = Math.atan2(a0.tx, a0.tz);
    chegada.position.set(a0.x, 0.06, a0.z);
    grupoPista.add(chegada);
    const portico = new THREE.Group();
    const matP = new THREE.MeshLambertMaterial({ color: tema.portico });
    for (const lado of [-1, 1]) {
      const poste = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 8, 10), matP);
      poste.position.set(lado * (L / 2 + 2), 4, 0);
      portico.add(poste);
    }
    const faixaTopo = new THREE.Mesh(
      new THREE.BoxGeometry(L + 5, 2.2, 0.6),
      new THREE.MeshBasicMaterial({ map: texturaCanvas(1024, 128, (g, w, h) => {
        g.fillStyle = tema.fundoPortico; g.fillRect(0, 0, w, h);
        const texto = 'BOLA KART · ' + pista.def.nome.toUpperCase();
        const letra = (tam) => (g.font = `700 ${tam}px Fredoka, Nunito, sans-serif`);
        letra(80);
        letra(Math.min(80, Math.floor((80 * (w - 64)) / g.measureText(texto).width))); // cabe inteiro
        g.fillStyle = tema.textoPortico; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(texto, w / 2, h / 2 + 4);
      }) }),
    );
    faixaTopo.position.y = 8;
    portico.add(faixaTopo);
    portico.position.set(a0.x, 0, a0.z);
    portico.rotation.y = Math.atan2(-a0.nz, a0.nx); // atravessado na pista, um poste de cada lado
    grupoPista.add(portico);

    // turbos (setas laranja no chão)
    const texTurbo = texturaCanvas(64, 64, (g) => {
      g.fillStyle = '#ff8a3d'; g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#ffe2c4';
      for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(10, 58 - k * 20); g.lineTo(32, 40 - k * 20); g.lineTo(54, 58 - k * 20); g.lineTo(54, 50 - k * 20); g.lineTo(32, 32 - k * 20); g.lineTo(10, 50 - k * 20); g.fill(); }
    });
    const matTurbo = new THREE.MeshBasicMaterial({ map: texTurbo });
    turbos = pista.turbos.map((i) => {
      const a = A[i];
      const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), matTurbo);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = Math.atan2(a.tx, a.tz) + Math.PI;
      m.position.set(a.x, 0.07, a.z);
      grupoPista.add(m);
      return { x: a.x, z: a.z };
    });

    // caixas de item
    const texCaixa = texturaCanvas(64, 64, (g) => {
      const grad = g.createLinearGradient(0, 0, 64, 64);
      grad.addColorStop(0, '#ff6fae'); grad.addColorStop(1, '#f6c344');
      g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
      g.strokeStyle = '#fff8'; g.lineWidth = 4; g.strokeRect(3, 3, 58, 58);
      g.fillStyle = '#fff'; g.font = '700 44px Fredoka, Nunito, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 32, 35);
    });
    const matCaixa = new THREE.MeshLambertMaterial({ map: texCaixa, transparent: true, opacity: 0.92 });
    caixas = [];
    pista.caixas.forEach((ci) => {
      const a = A[ci];
      for (const off of OFFSETS_CAIXA) caixas.push({ x: a.x + a.nx * off, z: a.z + a.nz * off, visivel: true, voltaEm: 0 });
    });
    // (todas juntas numa malha só: para a placa de vídeo é uma peça, não uma para cada caixa)
    malhaCaixas = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), matCaixa, caixas.length);
    malhaCaixas.frustumCulled = false;
    grupoPista.add(malhaCaixas);

    decorar(tema.decoracao);
  }

  function faixa(d1, d2, y, corDe) {
    const pos = [], cores = [], idx = [];
    const A = pista.amostras, N = pista.N;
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
    for (let i = 0; i < pista.N; i += 4) {
      const a = pista.amostras[i];
      const d = (a.x - x) ** 2 + (a.z - z) ** 2;
      if (d < melhor) melhor = d;
    }
    return Math.sqrt(melhor);
  }

  // pontos aleatórios fora da pista (perto, para dar vida ao caminho)
  function espalhar(qtd, perto, longe) {
    const lista = [];
    const A = pista.amostras;
    for (let t = 0; t < qtd * 8 && lista.length < qtd; t++) {
      const a = A[Math.floor(Math.random() * pista.N)];
      const lado = Math.random() < 0.5 ? -1 : 1;
      const d = pista.largura / 2 + perto + Math.random() * (longe - perto);
      const x = a.x + a.nx * d * lado, z = a.z + a.nz * d * lado;
      if (distanciaPista(x, z) < pista.largura / 2 + perto - 1) continue;
      lista.push({ x, z });
    }
    return lista;
  }

  function instancias(geo, mat, lista) {
    if (!lista.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, lista.length);
    const o = new THREE.Object3D();
    lista.forEach((it, i) => {
      o.position.set(it.x, it.y || 0, it.z);
      o.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
      o.scale.set(it.sx || 1, it.sy || it.sx || 1, it.sz || it.sx || 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (it.cor) m.setColorAt(i, new THREE.Color(it.cor));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    grupoPista.add(m);
    return m;
  }

  const aleat = (a, b) => a + Math.random() * (b - a);
  const escolher = (l) => l[Math.floor(Math.random() * l.length)];

  function decorar(tipo) {
    const lamb = (cor, extra) => new THREE.MeshLambertMaterial({ color: cor, ...(extra || {}) });
    if (tipo === 'pantano') {
      const arvores = espalhar(170, 6, 110).map((p) => ({ ...p, s: aleat(0.7, 1.6) }));
      instancias(new THREE.CylinderGeometry(0.5, 0.7, 3, 6), lamb('#4a3420'), arvores.map((p) => ({ x: p.x, z: p.z, y: 1.5 * p.s, sx: p.s })));
      instancias(new THREE.ConeGeometry(3, 7, 7), lamb('#ffffff'), arvores.map((p) => ({ x: p.x, z: p.z, y: 6 * p.s, sx: p.s, cor: escolher(['#2e7d32', '#3b8a2a', '#4a7d1f']) })));
      instancias(new THREE.SphereGeometry(1, 14, 10), lamb('#a6d14b', { emissive: '#3a5a10', transparent: true, opacity: 0.85 }),
        espalhar(70, 4, 80).map((p) => { const s = aleat(1, 3.5); return { ...p, y: s * 0.5, sx: s, sy: s * 0.75, sz: s }; }));
      // cogumelos fofos com chapéu rosa
      const cogus = espalhar(45, 3, 40).map((p) => ({ ...p, s: aleat(0.6, 1.4) }));
      instancias(new THREE.CylinderGeometry(0.35, 0.45, 1.6, 8), lamb('#f3ead8'), cogus.map((p) => ({ x: p.x, z: p.z, y: 0.8 * p.s, sx: p.s })));
      instancias(new THREE.SphereGeometry(1.1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), lamb('#ff6fae'), cogus.map((p) => ({ x: p.x, z: p.z, y: 1.5 * p.s, sx: p.s })));
      instancias(new THREE.CircleGeometry(1.6, 16), lamb('#5f9e2a'), espalhar(40, 3, 50).map((p) => ({ ...p, y: 0.03, rx: -Math.PI / 2, sx: aleat(0.8, 2) })));
    } else if (tipo === 'chiclete') {
      const cores = ['#ff6fae', '#7fd4ff', '#f6c344', '#a6d14b', '#c79bff', '#ff8a3d'];
      instancias(new THREE.SphereGeometry(1, 18, 14), lamb('#ffffff'), espalhar(90, 6, 110).map((p) => { const s = aleat(1.5, 5); return { ...p, y: s, sx: s, cor: escolher(cores) }; }));
      // bengalas listradas
      const texListra = texturaCanvas(32, 128, (g) => {
        g.fillStyle = '#fff'; g.fillRect(0, 0, 32, 128);
        g.fillStyle = '#ff4f8b';
        for (let y = -32; y < 160; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(32, y - 16); g.lineTo(32, y); g.lineTo(0, y + 16); g.fill(); }
      });
      instancias(new THREE.CylinderGeometry(0.45, 0.45, 9, 10), new THREE.MeshLambertMaterial({ map: texListra }),
        espalhar(50, 4, 70).map((p) => { const s = aleat(0.7, 1.3); return { ...p, y: 4.5 * s, sx: s, rz: aleat(-0.15, 0.15) }; }));
      // pirulitos
      const piru = espalhar(40, 4, 60).map((p) => ({ ...p, s: aleat(0.8, 1.4), ry: Math.random() * 6 }));
      instancias(new THREE.CylinderGeometry(0.18, 0.18, 6, 6), lamb('#f3ead8'), piru.map((p) => ({ x: p.x, z: p.z, y: 3 * p.s, sx: p.s })));
      const texEspiral = texturaCanvas(128, 128, (g) => {
        g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
        g.strokeStyle = '#ff6fae'; g.lineWidth = 9;
        g.beginPath();
        for (let t = 0; t < 26; t += 0.1) g.lineTo(64 + Math.cos(t) * t * 2.4, 64 + Math.sin(t) * t * 2.4);
        g.stroke();
      });
      instancias(new THREE.CylinderGeometry(2.2, 2.2, 0.5, 24), new THREE.MeshLambertMaterial({ map: texEspiral }),
        piru.map((p) => ({ x: p.x, z: p.z, y: 6.6 * p.s, sx: p.s, rx: Math.PI / 2, rz: p.ry })));
      instancias(new THREE.SphereGeometry(1, 12, 8), lamb('#ff9ccc'), espalhar(45, 2, 30).map((p) => { const s = aleat(0.8, 2); return { ...p, y: 0.1, sx: s, sy: 0.25, sz: s * 0.8 }; }));
    } else {
      // lixão: pilhas de pneu, sacos de lixo, caixotes e mostarda
      const pilhas = espalhar(60, 5, 90);
      const pneus = [];
      for (const p of pilhas) {
        const alt = 1 + Math.floor(Math.random() * 4);
        for (let k = 0; k < alt; k++) pneus.push({ x: p.x + aleat(-0.2, 0.2), z: p.z + aleat(-0.2, 0.2), y: 0.45 + k * 0.85, rx: Math.PI / 2, sx: 1 });
      }
      instancias(new THREE.TorusGeometry(1.2, 0.45, 8, 16), lamb('#1f1b1a'), pneus);
      instancias(new THREE.SphereGeometry(1, 10, 8), lamb('#ffffff'), espalhar(80, 3, 80).map((p) => {
        const s = aleat(0.9, 1.8); return { ...p, y: s * 0.7, sx: s, sy: s * 0.8, sz: s, cor: escolher(['#2a2a33', '#38382f', '#3d2f4a']) };
      }));
      instancias(new THREE.BoxGeometry(2.2, 2.2, 2.2), lamb('#8a6a3a'), espalhar(45, 4, 80).map((p) => { const s = aleat(0.8, 1.6); return { ...p, y: 1.1 * s, sx: s, ry: Math.random() * 3 }; }));
      const frascos = espalhar(30, 3, 50).map((p) => ({ ...p, s: aleat(0.8, 1.6) }));
      instancias(new THREE.CylinderGeometry(0.9, 1, 3.2, 12), lamb('#f6c344'), frascos.map((p) => ({ x: p.x, z: p.z, y: 1.6 * p.s, sx: p.s })));
      instancias(new THREE.ConeGeometry(0.6, 1.4, 10), lamb('#ff5d6c'), frascos.map((p) => ({ x: p.x, z: p.z, y: 3.9 * p.s, sx: p.s })));
      instancias(new THREE.CircleGeometry(1.8, 16), lamb('#f6c344', { emissive: '#4a3500' }), espalhar(35, 2, 40).map((p) => ({ ...p, y: 0.03, rx: -Math.PI / 2, sx: aleat(0.8, 2.2) })));
    }
  }

  // ---------- Karts ----------
  function rotuloNome(nome, corHex) {
    const tex = texturaCanvas(256, 64, (g, w) => {
      g.font = '700 34px Nunito, sans-serif';
      const larg = Math.min(w - 8, g.measureText(nome).width + 30);
      g.fillStyle = 'rgba(20,10,24,0.7)';
      g.beginPath(); g.roundRect((w - larg) / 2, 6, larg, 50, 20); g.fill();
      g.fillStyle = corHex; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(nome, w / 2, 33);
    });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
    s.scale.set(4, 1, 1);
    s.position.y = 3.8;
    s.renderOrder = 5;
    return s;
  }

  function atualizarCabeca(k, nome) {
    if (!k || k.bot || !k.cabeca) return;
    const av = imagemAvatarJogo(nome);
    const mat = k.cabeca.material;
    if (!mat.map || mat.map.image !== av.canvas) {
      const velha = mat.map;
      const nova = new THREE.CanvasTexture(av.canvas);
      nova.colorSpace = THREE.SRGBColorSpace;
      mat.map = nova;
      mat.needsUpdate = true;
      if (velha) velha.dispose();
      k.versaoCabeca = av.versao;
      return;
    }
    if (av.versao !== k.versaoCabeca) {
      mat.map.needsUpdate = true;
      k.versaoCabeca = av.versao;
    }
  }

  function texturaCabeca(nome, ehBot, cor) {
    const av = ehBot ? imagemBot(nome, cor) : imagemAvatar(nome);
    const tex = new THREE.CanvasTexture(av.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    av.pronto.then(() => { tex.needsUpdate = true; });
    return tex;
  }

  // Junta várias formas numa só (cada malha a menos é um pedido a menos para a placa de vídeo, em todos os quadros)
  function juntar(formas) { // [[forma, x, y, z, giro]]
    const pos = [], nor = [], idx = [];
    const m = new THREE.Matrix4(), n = new THREE.Matrix3(), v = new THREE.Vector3();
    for (const [f, x, y, z, giro] of formas) {
      m.makeRotationZ(giro || 0).setPosition(x, y, z);
      n.getNormalMatrix(m);
      const antes = pos.length / 3, P = f.attributes.position, N = f.attributes.normal;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(m); pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(N, i).applyMatrix3(n).normalize(); nor.push(v.x, v.y, v.z);
      }
      for (const k of f.index.array) idx.push(antes + k);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    g.userData.deTodos = true; // todos os karts usam a mesma
    return g;
  }
  function formasDoKart() {
    if (geoCor) return;
    geoCor = juntar([[new THREE.BoxGeometry(2.4, 0.5, 3.6), 0, 0.6, 0], [new THREE.BoxGeometry(1.8, 0.4, 1.2), 0, 0.7, 2.1]]); // base e bico
    const roda = new THREE.CylinderGeometry(0.5, 0.5, 0.45, 12);
    geoPreto = juntar([
      [new THREE.BoxGeometry(1.3, 0.9, 0.5), 0, 1.2, -0.9], [new THREE.BoxGeometry(2.6, 0.15, 0.7), 0, 1.5, -1.9], // banco e aerofólio
      ...[[-1.3, 1.25], [1.3, 1.25], [-1.3, -1.25], [1.3, -1.25]].map(([x, z]) => [roda, x, 0.5, z, Math.PI / 2]),
    ]);
  }

  function criarKart(nome, corHex, ehBot) {
    const grupo = new THREE.Group();
    const corpo = new THREE.Group();
    formasDoKart();
    corpo.add(
      new THREE.Mesh(geoCor, new THREE.MeshLambertMaterial({ color: corHex })),
      new THREE.Mesh(geoPreto, new THREE.MeshLambertMaterial({ color: '#1d1820' })),
    );
    // cabeça com a foto de perfil (ou carinha de robô)
    const cabeca = new THREE.Sprite(new THREE.SpriteMaterial({ map: texturaCabeca(nome, ehBot, corHex) }));
    cabeca.scale.set(1.9, 1.9, 1);
    cabeca.position.set(0, 2.1, -0.6);
    corpo.add(cabeca);
    // chama do turbo
    const chama = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.8, 10), new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.9 }));
    chama.rotation.x = -Math.PI / 2;
    chama.position.set(0, 0.7, -2.7);
    chama.visible = false;
    corpo.add(chama);
    // faíscas da derrapagem
    const matFaisca = new THREE.SpriteMaterial({ map: texFaisca, color: '#4fc3ff', transparent: true, depthWrite: false });
    const faiscas = [-1, 1].map((lado) => {
      const s = new THREE.Sprite(matFaisca);
      s.scale.set(0.9, 0.9, 1);
      s.position.set(lado * 1.3, 0.35, -1.7);
      s.visible = false;
      corpo.add(s);
      return s;
    });
    // bolha protetora
    const bolha = new THREE.Mesh(new THREE.SphereGeometry(2.7, 18, 14), new THREE.MeshLambertMaterial({ color: '#7fd4ff', emissive: '#2a6a99', transparent: true, opacity: 0.3, depthWrite: false }));
    bolha.position.y = 1.3;
    bolha.visible = false;
    grupo.add(corpo, bolha, rotuloNome(nome, corHex));
    cena.add(grupo);
    return { grupo, corpo, cabeca, chama, faiscas, matFaisca, bolha, nome, cor: corHex, bot: ehBot };
  }

  function removerKart(k) {
    cena.remove(k.grupo);
    descartar(k.grupo);
  }

  function efeitosKart(k, agora, turbo, escudo, nivelDrift) {
    k.chama.visible = turbo;
    if (turbo) {
      k.chama.scale.set(1, 0.8 + Math.random() * 0.5, 1);
      k.chama.material.color.set(Math.random() < 0.5 ? '#ffb347' : '#ff6fae');
    }
    k.bolha.visible = escudo;
    if (escudo) k.bolha.scale.setScalar(1 + Math.sin(agora / 160) * 0.04);
    for (const f of k.faiscas) {
      f.visible = nivelDrift > 0;
      if (nivelDrift) {
        const s = 0.6 + Math.random() * 0.7;
        f.scale.set(s, s, 1);
      }
    }
    if (nivelDrift) k.matFaisca.color.set(nivelDrift >= 2 ? '#ff8a3d' : '#4fc3ff');
  }

  function posicaoLargada(k) {
    return PK.posicaoLargada(pista, Math.max(0, k));
  }

  function prepararMeuKart() {
    const c = e.corredores.find((x) => x.id === eu);
    if (!c) return;
    if (meu && meu.cor !== c.cor) { removerKart(meu.malha); meu = null; }
    if (!meu) meu = { malha: criarKart(meuNome, c.cor, false), cor: c.cor };
    const p = posicaoLargada(e.fase === 'lobby' ? e.corredores.indexOf(c) : c.largada);
    Object.assign(meu, {
      x: p.x, z: p.z, a: p.a, v: 0, idx: p.idx, volta: 0, checkpoint: false, item: null, cargas: 0, roleta: null,
      turboAte: 0, rodandoAte: 0, lentoAte: 0, escudoAte: 0, terminou: false, giro: 0, dist: 0, lateral: 0,
      drift: 0, carga: 0, inclinacao: 0, contramaoDesde: 0, inicioVolta: e.inicio, melhor: null, ultimaVolta: null,
    });
    for (const cx of caixas) { cx.voltaEm = 0; cx.visivel = true; }
  }

  // ---------- Estado do servidor ----------
  function atualizar(estado) {
    const faseAntes = e && e.fase;
    e = estado;
    if (!THREE || !renderer) return;
    if (e.pista !== pistaId) {
      construirPista(e.pista);
      for (const r of remotos.values()) removerKart(r);
      remotos.clear();
      if (meu) { removerKart(meu.malha); meu = null; }
    }
    // karts dos outros (pessoas e bots)
    const ids = new Set(e.corredores.map((c) => c.id));
    for (const [id, r] of remotos) {
      const c = e.corredores.find((x) => x.id === id);
      if (!ids.has(id) || id === eu || (c && c.cor !== r.cor)) { removerKart(r); remotos.delete(id); }
    }
    e.corredores.forEach((c, k) => {
      if (c.id === eu || remotos.has(c.id)) return;
      const kart = criarKart(c.nome, c.cor, c.bot);
      const p = posicaoLargada(e.fase === 'lobby' ? k : c.largada);
      kart.grupo.position.set(p.x, 0, p.z);
      kart.grupo.rotation.y = p.a;
      remotos.set(c.id, Object.assign(kart, { alvo: { x: p.x, z: p.z, a: p.a }, l: 0, i: p.idx, c: false, s: false, e: false, b: false, d: 0, v: 0 }));
    });
    if ((e.fase === 'contagem' && faseAntes !== 'contagem') || (e.fase === 'lobby' && faseAntes !== 'lobby')) {
      e.corredores.forEach((c, k) => {
        const r = remotos.get(c.id);
        if (!r) return;
        const p = posicaoLargada(e.fase === 'lobby' ? k : c.largada);
        r.alvo = { x: p.x, z: p.z, a: p.a }; r.l = 0; r.i = p.idx; r.c = false; r.s = false; r.e = false; r.b = false; r.d = 0;
        r.grupo.position.set(p.x, 0, p.z);
        r.grupo.rotation.y = p.a;
      });
      if (e.souCorredor) prepararMeuKart();
      for (const p of projeteis.values()) cena.remove(p.malha);
      projeteis.clear();
      chule = null;
      alerta.hidden = true;
      tela.className = 'kart-tela';
    }
    if (!e.souCorredor && meu) { removerKart(meu.malha); meu = null; }
    if (e.souCorredor && !meu) prepararMeuKart();
    if (e.fase === 'corrida' && e.souCorredor) ligarMotor();
    if (e.fase !== 'corrida' && e.fase !== 'contagem') pararMotor();
    if (e.fase === 'fim' && faseAntes === 'corrida') {
      const primeiro = e.chegadas[0];
      Som.tocar(primeiro && primeiro.id === eu ? 'vitoria' : 'volta');
    }
    // poças e nuvens
    const pIds = new Set(e.perigos.map((p) => p.id));
    for (const [id, p] of perigos) if (!pIds.has(id)) { cena.remove(p.malha); perigos.delete(id); }
    for (const p of e.perigos) if (!perigos.has(p.id)) adicionarPerigo(p);
    // caixas que alguém acabou de pegar
    const agoraL = performance.now();
    for (const [c, ate] of e.caixas || []) esconderCaixa(c, agoraL + Math.max(0, ate - agoraServidor()));
    desenharPainel();
  }

  function evento(nome, d) {
    if (!THREE || !pista) return;
    const agora = performance.now();
    if (nome === 'kart-perigo') {
      adicionarPerigo(d);
      if (d.tipo === 'pum') Som.tocar('fedor');
    } else if (nome === 'kart-perigo-fim') {
      const p = perigos.get(d.id);
      if (p) {
        if (p.tipo === 'gosma') criarRespingo(p.x, p.z, '#a6d14b');
        cena.remove(p.malha);
        perigos.delete(d.id);
      }
    } else if (nome === 'kart-caixa') {
      esconderCaixa(d.c, agora + Math.max(0, d.ate - agoraServidor()));
    } else if (nome === 'kart-tique') {
      for (const [id, x, z, a, v, l, i, c, s, es, b] of d.bots) {
        const r = remotos.get(id);
        if (!r) continue;
        r.alvo = { x, z, a }; r.v = v; r.l = l; r.i = i; r.c = !!c; r.s = !!s; r.e = !!es; r.b = !!b; r.d = 0;
        r.visto = agora;
      }
      const vistos = new Set();
      for (const [id, x, z] of d.proj) {
        vistos.add(id);
        let p = projeteis.get(id);
        if (!p) {
          p = { malha: criarMeleca(), alvo: { x, z } };
          p.malha.position.set(x, 1, z);
          projeteis.set(id, p);
          Som.tocar('lancar');
        }
        p.alvo = { x, z };
      }
      for (const [id, p] of projeteis) if (!vistos.has(id)) { cena.remove(p.malha); projeteis.delete(id); }
    } else if (nome === 'kart-meleca-fim') {
      const p = projeteis.get(d.id);
      if (p) { cena.remove(p.malha); projeteis.delete(d.id); }
      criarRespingo(d.x, d.z, '#7fbf2a');
    } else if (nome === 'kart-chule') {
      chule = { alvo: d.alvo, ate: agora + Math.max(0, d.ate - agoraServidor()), malha: criarBomba() };
      if (d.alvo === eu) {
        alerta.hidden = false;
        alerta.replaceChildren(icone('bomb'), textoSpan(`BOMBA DE CHULÉ VINDO EM VOCÊ!`));
      } else {
        avisoCentro(`${d.porNome} jogou a bomba de chulé em ${d.alvoNome}!`, 1800, 'pequena');
      }
    } else if (nome === 'kart-atingido') {
      atingido(d, agora);
    } else if (nome === 'kart-largada') {
      ultimoSegundo = null;
    }
  }

  function posRemota(p) {
    const r = remotos.get(p.id);
    if (!r) return;
    r.alvo = { x: p.x, z: p.z, a: p.a };
    r.l = p.l; r.i = p.i; r.c = p.c; r.s = p.s; r.v = p.v; r.e = p.e; r.b = p.b; r.d = p.d;
    r.visto = performance.now();
  }

  function esconderCaixa(c, ate) {
    const cx = caixas[c];
    if (!cx) return;
    cx.voltaEm = Math.max(cx.voltaEm, ate);
    cx.visivel = false;
  }

  function adicionarPerigo(p) {
    if (perigos.has(p.id)) return;
    let malha;
    if (p.tipo === 'pum') {
      malha = new THREE.Group();
      const mat = new THREE.MeshLambertMaterial({ color: '#b5e36a', emissive: '#4a6a10', transparent: true, opacity: 0.45, depthWrite: false });
      for (let k = 0; k < 5; k++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(aleat(2, 3.4), 12, 10), mat);
        s.position.set(aleat(-2.5, 2.5), aleat(1, 3), aleat(-2.5, 2.5));
        malha.add(s);
      }
      malha.position.set(p.x, 0, p.z);
    } else {
      malha = new THREE.Group();
      const poca = new THREE.Mesh(new THREE.CircleGeometry(2, 22), new THREE.MeshLambertMaterial({ color: '#a6d14b', emissive: '#3f6a10', transparent: true, opacity: 0.95 }));
      poca.rotation.x = -Math.PI / 2;
      poca.position.y = 0.09;
      malha.add(poca);
      const matBolha = new THREE.MeshLambertMaterial({ color: '#c8f07a', emissive: '#3f6a10' });
      for (let k = 0; k < 4; k++) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(aleat(0.2, 0.45), 8, 6), matBolha);
        b.position.set(aleat(-1.2, 1.2), 0.15, aleat(-1.2, 1.2));
        malha.add(b);
      }
      malha.position.set(p.x, 0, p.z);
    }
    cena.add(malha);
    perigos.set(p.id, { ...p, malha, criada: performance.now(), meAcertou: false });
  }

  function criarMeleca() {
    const g = new THREE.Group();
    const bola = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 10), new THREE.MeshLambertMaterial({ color: '#8cc63f', emissive: '#2f4a0a' }));
    g.add(bola);
    const matPinta = new THREE.MeshLambertMaterial({ color: '#5a8a1f' });
    for (let k = 0; k < 6; k++) {
      const pinta = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 5), matPinta);
      const a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI;
      pinta.position.set(Math.sin(b) * Math.cos(a) * 0.85, Math.cos(b) * 0.85, Math.sin(b) * Math.sin(a) * 0.85);
      g.add(pinta);
    }
    cena.add(g);
    return g;
  }

  function criarBomba() {
    const g = new THREE.Group();
    const bola = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 12), new THREE.MeshLambertMaterial({ color: '#3a2f3f' }));
    const pavio = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.9, 6), new THREE.MeshLambertMaterial({ color: '#c9a36a' }));
    pavio.position.y = 1.6;
    const fogo = new THREE.Sprite(new THREE.SpriteMaterial({ map: texFaisca, color: '#ffb347', transparent: true, depthWrite: false }));
    fogo.position.y = 2.1;
    fogo.scale.set(1.2, 1.2, 1);
    // "fumaça" verde de chulé
    const fumaca = new THREE.Sprite(new THREE.SpriteMaterial({ map: texFaisca, color: '#a6d14b', transparent: true, opacity: 0.6, depthWrite: false }));
    fumaca.scale.set(4, 4, 1);
    g.add(bola, pavio, fogo, fumaca);
    g.visible = false;
    cena.add(g);
    return g;
  }

  function criarRespingo(x, z, cor) {
    const mat = new THREE.MeshLambertMaterial({ color: cor, emissive: '#2a3a0a', transparent: true, opacity: 1 });
    const pecas = [];
    for (let k = 0; k < 10; k++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(aleat(0.2, 0.5), 6, 5), mat);
      m.position.set(x, 1, z);
      cena.add(m);
      pecas.push({ m, vx: aleat(-8, 8), vy: aleat(4, 10), vz: aleat(-8, 8) });
    }
    efeitos.push({ tipo: 'respingo', pecas, mat, ate: performance.now() + 900 });
  }

  function criarExplosao(x, z) {
    const mat = new THREE.MeshBasicMaterial({ color: '#c8f07a', transparent: true, opacity: 0.8, depthWrite: false });
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), mat);
    m.position.set(x, 1, z);
    cena.add(m);
    efeitos.push({ tipo: 'explosao', m, mat, inicio: performance.now(), ate: performance.now() + 900 });
  }

  function posicaoDe(id) {
    if (id === eu && meu) return { x: meu.x, z: meu.z };
    const r = remotos.get(id);
    return r ? { x: r.grupo.position.x, z: r.grupo.position.z } : null;
  }

  function atingido(d, agora) {
    const pos = posicaoDe(d.alvo);
    if (d.tipo === 'chule') {
      if (pos) criarExplosao(pos.x, pos.z);
      Som.tocar('explosao');
      if (chule) { cena.remove(chule.malha); chule = null; }
      alerta.hidden = true;
    } else if (d.tipo === 'meleca' && pos) {
      criarRespingo(pos.x, pos.z, '#8cc63f');
    }
    if (d.alvo === eu && meu) {
      if (meu.escudoAte > agora) {
        meu.escudoAte = 0;
        Som.tocar('escudo');
        avisoCentro('A bolha te protegeu!', 1200);
        return;
      }
      if (d.tipo === 'pum') {
        meu.lentoAte = agora + 1600;
        for (const p of perigos.values()) if (p.tipo === 'pum' && Math.hypot(p.x - meu.x, p.z - meu.z) < 16) p.meAcertou = true;
        avisoCentro('QUE FEDOR! Ficou tonto', 1300);
      } else {
        meu.rodandoAte = agora + (d.tipo === 'chule' ? 1800 : d.tipo === 'meleca' ? 1000 : 1200);
        meu.v = d.tipo === 'chule' ? 0 : meu.v * 0.3;
        meu.drift = 0;
        tremor = d.tipo === 'chule' ? 1.4 : 0.6;
        Som.tocar(d.tipo === 'chule' ? 'atingido' : 'splat');
        avisoCentro(d.tipo === 'chule' ? 'BOMBA DE CHULÉ!' : `${d.por || 'Alguém'} te acertou com meleca!`, 1500);
      }
      flashTela(d.tipo === 'pum' ? 'pum' : 'dano');
    } else if (d.por && d.por === meuNome) {
      Som.tocar('acerto');
      avisoCentro(`Acertou ${d.alvoNome}!`, 1200, 'pequena');
    }
  }

  function flashTela(tipo) {
    tela.className = 'kart-tela';
    void tela.offsetWidth;
    tela.className = 'kart-tela ' + tipo;
  }

  // ---------- Painel (lobby / resultado) ----------
  function avatarCorredor(c, tam) {
    if (!c.bot) return elAvatarJogo(c.nome, tam);
    let url = cacheBotsUrl.get(c.nome + c.cor);
    if (!url) { url = imagemBot(c.nome, c.cor).canvas.toDataURL(); cacheBotsUrl.set(c.nome + c.cor, url); }
    const img = document.createElement('img');
    img.className = 'av';
    img.src = url;
    img.style.width = img.style.height = tam + 'px';
    img.alt = '';
    return img;
  }

  function desenhoPista(id, w, h, cor) {
    if (desenhosPista.has(id)) return desenhosPista.get(id); // (o lobby é refeito a cada clique de alguém)
    const c = document.createElement('canvas');
    desenhosPista.set(id, c);
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    const A = PK.montarPista(id).amostras;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const a of A) { minX = Math.min(minX, a.x); maxX = Math.max(maxX, a.x); minZ = Math.min(minZ, a.z); maxZ = Math.max(maxZ, a.z); }
    const s = Math.min((w - 16) / (maxX - minX), (h - 16) / (maxZ - minZ));
    const ox = (w - (maxX - minX) * s) / 2 - minX * s, oz = (h - (maxZ - minZ) * s) / 2 - minZ * s;
    g.lineJoin = 'round';
    g.beginPath();
    A.forEach((a, i) => (i ? g.lineTo(ox + a.x * s, oz + a.z * s) : g.moveTo(ox + a.x * s, oz + a.z * s)));
    g.closePath();
    g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 9; g.stroke();
    g.strokeStyle = cor; g.lineWidth = 5; g.stroke();
    g.fillStyle = '#fff';
    g.fillRect(ox + A[0].x * s - 3, oz + A[0].z * s - 5, 6, 10);
    return c;
  }

  function desenharPainel() {
    painel.replaceChildren();
    painel.hidden = !(e.fase === 'lobby' || e.fase === 'fim');
    if (painel.hidden) return;
    const caixa = criarEl('div', 'kart-caixa');
    if (e.fase === 'fim') desenharResultado(caixa);
    else desenharLobby(caixa);
    painel.append(caixa);
  }

  function desenharResultado(caixa) {
    const nomePista = (e.opcoes.pistas.find((p) => p.id === e.pista) || {}).nome || '';
    const h = criarEl('h3', 'titulo');
    h.append(icone('flag'), document.createTextNode(' Resultado · ' + nomePista));
    caixa.append(h);
    const tab = criarEl('ol', 'kart-resultado');
    const medalhas = ['trophy', 'medal', 'medal'];
    e.chegadas.forEach((c, i) => {
      const cor = (e.corredores.find((x) => x.id === c.id) || {}).cor;
      const li = criarEl('li', (i === 0 ? 'primeiro ' : '') + (c.id === eu ? 'sou-eu' : ''));
      const pos = criarEl('b', 'kart-lugar lugar-' + (i + 1));
      if (i < 3) pos.append(icone(medalhas[i]));
      else pos.textContent = i + 1 + 'º';
      li.append(pos, avatarCorredor({ ...c, cor }, 34), textoSpan(c.nome, 'kart-res-nome'),
        criarEl('span', 'kart-t', formatarTempo(c.tempo)), criarEl('span', 'kart-t melhor', c.melhor ? 'melhor volta ' + formatarTempo(c.melhor) : ''));
      tab.append(li);
    });
    (e.naoTerminaram || []).forEach((c) => {
      const cor = (e.corredores.find((x) => x.id === c.id) || {}).cor;
      const li = criarEl('li', 'nao-terminou');
      li.append(criarEl('b', 'kart-lugar', '–'), avatarCorredor({ ...c, cor }, 34), textoSpan(c.nome, 'kart-res-nome'), criarEl('span', 'kart-t', 'não terminou'), criarEl('span', 'kart-t', ''));
      tab.append(li);
    });
    caixa.append(tab);
    const botoes = criarEl('div', 'kart-botoes');
    const denovo = botoes.appendChild(botaoIcone('rotate-ccw', 'Correr de novo', 'primario'));
    denovo.onclick = () => { deitarParaCorrer(); acaoJogo('comecar'); };
    const lobby = botoes.appendChild(botaoIcone('settings-2', 'Trocar pista e pilotos', 'secundario'));
    lobby.onclick = () => acaoJogo('novo');
    caixa.append(botoes);
  }

  function desenharLobby(caixa) {
    const h = criarEl('h3', 'titulo');
    h.append(icone('kart'), document.createTextNode(' Bola Kart'));
    caixa.append(h);
    // pistas
    const pistas = criarEl('div', 'kart-pistas');
    for (const p of e.opcoes.pistas) {
      const def = PK.PISTAS.find((x) => x.id === p.id);
      const card = criarEl('button', 'kart-pista' + (e.pista === p.id ? ' escolhida' : ''));
      card.type = 'button';
      card.style.setProperty('--cor-pista', def.tema.portico);
      card.append(desenhoPista(p.id, 150, 90, def.tema.portico), criarEl('b', '', p.nome), criarEl('small', '', p.descricao));
      card.onclick = () => acaoJogo('pista', { id: p.id });
      pistas.append(card);
    }
    caixa.append(pistas);
    // opções
    const opcoes = criarEl('div', 'kart-opcoes');
    const grupo = (rotulo, valores, atual, fmt, acao) => {
      const g = criarEl('div', 'fut-grupo');
      g.append(criarEl('span', 'det-rotulo', rotulo));
      valores.forEach((v) => {
        const b = criarEl('button', 'chip' + (v === atual ? ' ativa' : ''), fmt(v));
        b.type = 'button';
        b.onclick = () => acao(v);
        g.append(b);
      });
      return g;
    };
    opcoes.append(grupo('Voltas', e.opcoes.voltas, e.voltas, String, (n) => acaoJogo('voltas', { n })));
    opcoes.append(grupo('Bots', [...Array(e.opcoes.maxBots + 1).keys()], e.nBots, String, (n) => acaoJogo('bots', { n })));
    caixa.append(opcoes);
    // pilotos
    caixa.append(criarEl('div', 'det-rotulo', 'Pilotos'));
    const lista = criarEl('ul', 'kart-pilotos');
    e.corredores.forEach((c) => {
      const li = criarEl('li', c.id === eu ? 'sou-eu' : '');
      const bolinha = criarEl('span', 'kart-cor');
      bolinha.style.background = c.cor;
      li.append(bolinha, avatarCorredor(c, 28), textoSpan(c.nome + (c.id === eu ? ' (você)' : '')));
      if (c.bot) li.append(criarEl('small', 'kart-tag', 'bot'));
      lista.append(li);
    });
    if (!e.corredores.length) lista.append(criarEl('li', 'vazio', 'Ninguém entrou ainda'));
    caixa.append(lista);
    if (e.souCorredor) {
      const cores = criarEl('div', 'kart-cores');
      cores.append(criarEl('span', 'det-rotulo', 'Cor do seu kart'));
      const minha = (e.corredores.find((c) => c.id === eu) || {}).cor;
      for (const cor of e.opcoes.cores) {
        const ocupada = e.corredores.some((c) => c.cor === cor && c.id !== eu && !c.bot);
        const b = criarEl('button', 'kart-amostra' + (cor === minha ? ' minha' : '') + (ocupada ? ' ocupada' : ''));
        b.type = 'button';
        b.style.background = cor;
        b.title = ocupada ? 'Já é de outra pessoa' : 'Usar esta cor';
        b.disabled = ocupada;
        b.onclick = () => acaoJogo('cor', { cor });
        cores.append(b);
      }
      caixa.append(cores);
    }
    const botoes = criarEl('div', 'kart-botoes');
    const entrar = botaoIcone(e.souCorredor ? 'log-out' : 'user-plus', e.souCorredor ? 'Sair da corrida' : 'Entrar na corrida', e.souCorredor ? 'secundario' : 'primario');
    entrar.onclick = () => { acaoJogo(e.souCorredor ? 'sair' : 'entrar'); };
    const comecar = botaoIcone('flag', 'Começar corrida', 'primario');
    comecar.onclick = () => { deitarParaCorrer(); acaoJogo('comecar'); };
    botoes.append(entrar, comecar);
    caixa.append(botoes);
    // itens
    const itens = criarEl('div', 'kart-itens');
    for (const k of LISTA_ITENS) {
      const it = criarEl('div', 'kart-item-info');
      it.title = ITENS[k].desc;
      it.append(icone(ITENS[k].icone), textoSpan(ITENS[k].nome));
      itens.append(it);
    }
    caixa.append(criarEl('div', 'det-rotulo', 'Itens das caixas'), itens);
    caixa.append(criarEl('p', 'kart-controles', toque ? 'O kart acelera sozinho. Arraste o dedo no lado esquerdo para virar; do lado direito ficam Derrapar, o item e o freio. Dá para jogar em pé ou deitado.' : 'W/↑ acelera · S/↓ freia e dá ré · A D/← → vira · Shift derrapa (solte para ganhar mini turbo) · Espaço usa o item · R volta para a pista'));
  }

  // (a tela cheia e a rotação só são liberadas pelo navegador na hora do toque)
  function deitarParaCorrer() { if (toque && (e.souCorredor || !e.corredores.length)) window.Cel?.soJogo(true, true); setTimeout(() => { if (!naCorrida) window.Cel?.soJogo(false); }, 3000); }

  function formatarTempo(ms) {
    const s = Math.max(0, ms) / 1000;
    return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
  }

  // ---------- Itens ----------
  function minhaPosicao() {
    const ordem = classificacao();
    return { pos: ordem.findIndex((x) => x.id === eu) + 1, total: ordem.length, ordem };
  }

  function sortearItemLocal() {
    const { pos, total } = minhaPosicao();
    const f = total > 1 ? (pos - 1) / (total - 1) : 0;
    const pesos = {
      gosma: 30 * (1 - f) + 8, escudo: 16 * (1 - f) + 6, meleca: 20, turbo: 14 + 16 * f, turbo3: 3 + 22 * f,
      pum: 8 + 10 * f, chule: total >= 3 && f > 0.5 ? 12 * f : 0,
    };
    let soma = 0;
    for (const k in pesos) soma += pesos[k];
    let r = Math.random() * soma;
    for (const k in pesos) { r -= pesos[k]; if (r <= 0) return k; }
    return 'turbo';
  }

  function usarItem() {
    if (!meu || !meu.item || meu.terminou || !podeDirigir() || meu.roleta) return;
    const agora = performance.now();
    const tipo = meu.item;
    if (tipo === 'turbo' || tipo === 'turbo3') {
      meu.turboAte = agora + (tipo === 'turbo' ? 1600 : 1300);
      Som.tocar('turbo');
      avisoCentro('TURBO!', 700);
    } else if (tipo === 'escudo') {
      meu.escudoAte = agora + 8000;
      Som.tocar('escudo');
    } else if (tipo === 'gosma') {
      acaoJogo('item', { tipo, x: meu.x - Math.sin(meu.a) * 4, z: meu.z - Math.cos(meu.a) * 4 });
      Som.tocar('splat');
    } else if (tipo === 'meleca') {
      acaoJogo('item', { tipo, idx: meu.idx, lateral: meu.lateral });
    } else if (tipo === 'pum') {
      acaoJogo('item', { tipo, x: meu.x, z: meu.z });
    } else if (tipo === 'chule') {
      acaoJogo('item', { tipo });
      Som.tocar('lancar');
    }
    meu.cargas--;
    if (meu.cargas <= 0) meu.item = null;
  }

  function voltarParaPista() {
    if (!meu || !podeDirigir() || meu.terminou) return;
    const a = pista.amostras[meu.idx];
    meu.x = a.x; meu.z = a.z; meu.a = Math.atan2(a.tx, a.tz); meu.v = 0; meu.drift = 0;
  }

  function avisoCentro(texto, ms, classe) {
    mensagem = { texto, ate: performance.now() + ms, classe: classe || '' };
  }

  const podeDirigir = () => e && e.fase === 'corrida' && agoraServidor() >= e.inicio;

  // ---------- Motor ----------
  function ligarMotor() {
    if (motor || !meu) return;
    try { motor = Som.criarMotor(); } catch { motor = null; }
  }
  function pararMotor() {
    if (motor) { try { motor.parar(); } catch { /* ok */ } }
    motor = null;
  }

  // ---------- Física do meu kart ----------
  function fisica(dt, agora) {
    const m = meu;
    const dirigir = podeDirigir() && !m.terminou && (!toque || aVista); // foi para o chat: o kart para sozinho
    const rodando = agora < m.rodandoAte;
    const turbo = agora < m.turboAte;
    const lento = agora < m.lentoAte;
    const naPista = m.dist < pista.largura / 2 + 1.6;
    let max = turbo ? VEL_TURBO : naPista ? VEL_MAX : VEL_FORA;
    if (lento && !turbo) max *= 0.55;
    const acel = dirigir && !rodando && (teclas.cima || (toque && !teclas.baixo));
    const freio = dirigir && !rodando && teclas.baixo;
    if (turbo && dirigir) m.v += 60 * dt;
    else if (acel) m.v += (m.v < 0 ? 40 : 26) * dt;
    else if (freio) m.v -= (m.v > 0 ? 45 : 16) * dt;
    else m.v -= Math.sign(m.v) * Math.min(Math.abs(m.v), 11 * dt);
    if (m.terminou) max = 12;
    if (m.v > max) m.v = Math.max(max, m.v - 55 * dt);
    if (m.v < -VEL_RE) m.v = -VEL_RE;
    const virar = dirigir && !rodando ? (eixo !== null ? eixo : (teclas.esq ? 1 : 0) - (teclas.dir ? 1 : 0)) : 0;
    if (rodando) {
      m.giro += 14 * dt;
      m.v *= 1 - 2.5 * dt;
      m.drift = 0;
    } else {
      m.giro = 0;
      // derrapagem: segura Shift numa curva, solta para ganhar turbo
      if (!m.drift && teclas.drift && Math.abs(virar) > 0.25 && m.v > 15 && dirigir) {
        m.drift = Math.sign(virar);
        m.carga = 0;
      }
      if (m.drift && (!teclas.drift || m.v < 10 || !dirigir)) {
        const nivel = m.carga > 1.8 ? 2 : m.carga > 0.9 ? 1 : 0;
        if (nivel && teclas.drift === false && m.v >= 10) {
          m.turboAte = Math.max(m.turboAte, agora + (nivel === 2 ? 1100 : 650));
          Som.tocar('turbo');
        }
        m.drift = 0;
        m.carga = 0;
      }
      const fator = Math.max(-1, Math.min(1, m.v / 12));
      if (m.drift) {
        const forca = m.drift * (1 + 0.5 * virar * m.drift);
        m.a += forca * 2.0 * dt * fator;
        m.carga += dt * (virar * m.drift > 0.5 ? 1.3 : 0.7);
      } else {
        m.a += virar * 2.1 * dt * fator;
      }
    }
    m.inclinacao += ((m.drift ? m.drift * 0.38 : virar * 0.06 * Math.min(1, m.v / 20)) - m.inclinacao) * Math.min(1, dt * 8);
    m.x += Math.sin(m.a) * m.v * dt;
    m.z += Math.cos(m.a) * m.v * dt;

    // posição na pista, voltas
    const antes = m.idx;
    const achado = PK.acharIdx(pista, m.x, m.z, m.idx);
    m.idx = achado.idx; m.dist = achado.dist; m.lateral = achado.lateral;
    const limite = pista.largura / 2 + 16; // parede invisível longe da pista
    if (achado.dist > limite) {
      const a = pista.amostras[m.idx];
      const s = Math.sign(achado.lateral);
      m.x = a.x + a.nx * s * limite; m.z = a.z + a.nz * s * limite;
      m.v *= 0.6;
    }
    const N = pista.N;
    if (m.idx > N * 0.45 && m.idx < N * 0.55) m.checkpoint = true;
    if (antes > N * 0.85 && m.idx < N * 0.15) {
      if (m.checkpoint && !m.terminou) {
        const tVolta = agoraServidor() - m.inicioVolta;
        m.inicioVolta = agoraServidor();
        m.ultimaVolta = tVolta;
        if (!m.melhor || tVolta < m.melhor) m.melhor = tVolta;
        m.volta++;
        m.checkpoint = false;
        if (m.volta >= e.voltas) {
          m.terminou = true;
          m.drift = 0;
          acaoJogo('chegou', { melhor: m.melhor });
          avisoCentro('CHEGOU!', 3000);
          Som.tocar('vitoria');
        } else if (m.volta === e.voltas - 1) {
          avisoCentro('ÚLTIMA VOLTA!', 1800);
          Som.tocar('volta');
        } else {
          avisoCentro(`Volta ${m.volta + 1}/${e.voltas}`, 1300);
          Som.tocar('volta');
        }
      }
    } else if (antes < N * 0.15 && m.idx > N * 0.85) {
      m.checkpoint = false; // passou a linha de ré
    }
    // contramão
    const a = pista.amostras[m.idx];
    const dot = Math.sin(m.a) * a.tx + Math.cos(m.a) * a.tz;
    if (dirigir && m.v > 4 && dot < -0.3) { if (!m.contramaoDesde) m.contramaoDesde = agora; } else m.contramaoDesde = 0;

    if (!dirigir) return;
    // turbos no chão
    for (const t of turbos) {
      if ((t.x - m.x) ** 2 + (t.z - m.z) ** 2 < 3.6 ** 2) {
        if (m.turboAte < agora + 200) Som.tocar('turbo');
        m.turboAte = Math.max(m.turboAte, agora + 1100);
      }
    }
    // caixas
    caixas.forEach((c, k) => {
      if (c.voltaEm > agora) return;
      if ((c.x - m.x) ** 2 + (c.z - m.z) ** 2 < 2.7 ** 2) {
        c.voltaEm = agora + 5000;
        c.visivel = false;
        acaoJogo('caixa', { c: k });
        if (!m.item && !m.roleta) {
          m.roleta = { ate: agora + 1100, final: sortearItemLocal(), prox: 0 };
          Som.tocar('pegouItem');
        }
      }
    });
    // poças de gosma e nuvens de pum
    for (const [id, p] of perigos) {
      const d = Math.hypot(p.x - m.x, p.z - m.z);
      if (p.tipo === 'gosma') {
        if (p.dono === eu && agora - p.criada < 1500) continue;
        if (d < 2.4 && !rodando) {
          acaoJogo('pisou', { id });
          cena.remove(p.malha);
          perigos.delete(id);
          criarRespingo(p.x, p.z, '#a6d14b');
          if (m.escudoAte > agora) {
            m.escudoAte = 0;
            Som.tocar('escudo');
            avisoCentro('A bolha te protegeu!', 1200);
          } else {
            m.rodandoAte = agora + 1200;
            m.v *= 0.35;
            m.drift = 0;
            tremor = 0.5;
            Som.tocar('splat');
            avisoCentro('ESCORREGOU NA GOSMA!', 1200);
            flashTela('dano');
          }
        }
      } else if (p.tipo === 'pum' && p.dono !== eu && !p.meAcertou && d < 6) {
        p.meAcertou = true;
        if (m.escudoAte > agora) { m.escudoAte = 0; Som.tocar('escudo'); continue; }
        m.lentoAte = agora + 1600;
        avisoCentro('QUE FEDOR! Ficou tonto', 1300);
        flashTela('pum');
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

  function classificacao() {
    return e.corredores.map((c) => {
      const chegada = e.chegadas.findIndex((x) => x.id === c.id);
      let pr;
      if (c.id === eu && meu) pr = PK.progresso(pista, meu.volta, meu.idx, meu.checkpoint);
      else { const r = remotos.get(c.id); pr = r ? PK.progresso(pista, r.l, r.i, r.c) : -pista.N; }
      return { ...c, pr: chegada >= 0 ? 1e9 - chegada : pr };
    }).sort((a, b) => b.pr - a.pr);
  }

  // ---------- Loop ----------
  function quadro(agora) {
    raf = requestAnimationFrame(quadro);
    if (!renderer || !e || !pista) return;
    const correndo = e.fase === 'contagem' || e.fase === 'corrida';
    medirMonitor(agora);
    if (++pulados < voltasPorQuadro(correndo)) return;
    pulados = 0;
    const dt = Math.min(0.05, (agora - ultimoT) / 1000);
    ultimoT = agora;
    const estavaVendo = aVista;
    aVista = jogoVisivel();
    if (aVista && !estavaVendo && naCorrida) window.Cel?.soJogo(true); // voltou do chat no meio da corrida

    if (meu && correndo) fisica(dt, agora);
    if (meu) {
      const g = meu.malha.grupo;
      g.position.set(meu.x, 0, meu.z);
      g.rotation.y = meu.a + meu.giro;
      meu.malha.corpo.rotation.y = meu.inclinacao || 0;
      meu.malha.cabeca.position.y = 2.1 + Math.sin(agora / 90) * 0.06 * Math.min(1, Math.abs(meu.v) / 10);
      meu.malha.cabeca.position.x = Math.sin(agora / 130) * 0.08 * Math.min(1, Math.abs(meu.v) / 10);
      const nivel = meu.drift ? (meu.carga > 1.8 ? 2 : meu.carga > 0.9 ? 1 : 0) : 0;
      efeitosKart(meu.malha, agora, agora < meu.turboAte, agora < meu.escudoAte, nivel);
      if (meu.roleta) {
        if (agora >= meu.roleta.prox) { Som.tocar('roleta'); meu.roleta.prox = agora + 80; }
        if (agora >= meu.roleta.ate) {
          meu.item = meu.roleta.final;
          meu.cargas = meu.item === 'turbo3' ? 3 : 1;
          meu.roleta = null;
          Som.tocar('pegouItem');
        }
      }
      if (motor) motor.velocidade(meu.v, correndo);
      if (agora - ultimoEnvio > 66 && correndo) {
        ultimoEnvio = agora;
        socket.volatile.emit('kart-pos', {
          x: meu.x, z: meu.z, a: meu.a + meu.giro, v: meu.v, l: meu.volta, i: meu.idx, c: meu.checkpoint,
          s: agora < meu.rodandoAte, e: agora < meu.escudoAte, b: agora < meu.turboAte, d: nivel,
        });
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
      efeitosKart(r, agora, r.b, r.e, r.d);
    }
    molde ||= new THREE.Object3D();
    molde.rotation.y += dt * 1.6;
    molde.rotation.x += dt * 0.7;
    caixas.forEach((c, i) => {
      if (!c.visivel && c.voltaEm <= agora) c.visivel = true;
      molde.position.set(c.x, 1.4 + Math.sin(agora / 300 + c.x) * 0.25, c.z);
      molde.scale.setScalar(c.visivel ? 1 : 0);
      molde.updateMatrix();
      malhaCaixas.setMatrixAt(i, molde.matrix);
    });
    malhaCaixas.instanceMatrix.needsUpdate = true;
    for (const p of projeteis.values()) {
      const m = p.malha.position;
      m.x += (p.alvo.x - m.x) * k;
      m.z += (p.alvo.z - m.z) * k;
      m.y = 1 + Math.abs(Math.sin(agora / 120)) * 0.6;
      p.malha.rotation.x += dt * 8;
    }
    for (const p of perigos.values()) {
      if (p.tipo !== 'pum') continue;
      const resta = Math.max(0, (p.ate - agoraServidor()) / 3200);
      p.malha.scale.setScalar(0.8 + (1 - resta) * 0.6 + Math.sin(agora / 200) * 0.05);
      p.malha.children.forEach((s) => (s.material.opacity = 0.45 * Math.min(1, resta * 2)));
    }
    if (chule) {
      const pos = posicaoDe(chule.alvo);
      const falta = chule.ate - agora;
      chule.malha.visible = !!pos && falta < 1600;
      if (pos) chule.malha.position.set(pos.x, Math.max(1.5, (falta / 1600) * 34), pos.z);
      if (falta < -1500) { cena.remove(chule.malha); chule = null; alerta.hidden = true; }
      if (chule && chule.alvo === eu && Math.floor(falta / 300) !== chule.ultimoBip && falta > 0) {
        chule.ultimoBip = Math.floor(falta / 300);
        Som.tocar('bip', false);
      }
    }
    efeitos = efeitos.filter((f) => {
      const resta = (f.ate - agora) / 900;
      if (f.tipo === 'respingo') {
        for (const pc of f.pecas) {
          pc.vy -= 25 * dt;
          pc.m.position.x += pc.vx * dt; pc.m.position.y = Math.max(0.1, pc.m.position.y + pc.vy * dt); pc.m.position.z += pc.vz * dt;
        }
        f.mat.opacity = Math.max(0, resta);
      } else {
        const s = 1 + (1 - resta) * 9;
        f.m.scale.setScalar(s);
        f.mat.opacity = Math.max(0, resta * 0.8);
      }
      if (agora > f.ate) {
        if (f.pecas) f.pecas.forEach((pc) => cena.remove(pc.m));
        else cena.remove(f.m);
        return false;
      }
      return true;
    });
    posicionarCamera(dt, agora);
    if (!aVista) return; // o jogo está escondido: não gasta a placa de vídeo à toa
    // câmera ao vivo na cabeça de cada piloto (quando a pessoa está com a câmera ligada)
    if (meu) atualizarCabeca(meu.malha, meuNome);
    for (const r of remotos.values()) atualizarCabeca(r, r.nome);
    renderer.render(cena, camera);
    if (correndo) medirPeso(dt);
    if (agora - ultimoHud < (toque ? 90 : 45)) return; // os números e o mapa andam mais devagar que o 3D
    ultimoHud = agora;
    desenharHud(agora);
    desenharMinimapa();
  }

  function posicionarCamera(dt, agora) {
    let alvo = null;
    if (meu && e.fase !== 'lobby') alvo = { x: meu.x, z: meu.z, a: meu.a };
    else if (e.fase !== 'lobby') {
      // quem está assistindo segue quem está na frente
      const lider = classificacao().find((c) => c.id !== eu && remotos.has(c.id));
      if (lider) { const r = remotos.get(lider.id); alvo = { x: r.grupo.position.x, z: r.grupo.position.z, a: r.grupo.rotation.y }; }
    }
    if (!alvo) {
      // câmera passeando pela pista
      const i = Math.floor((agora / 55) % pista.N);
      const a = pista.amostras[i];
      const b = pista.amostras[(i + 25) % pista.N];
      camera.position.lerp(new THREE.Vector3(a.x + a.nx * 22, 14, a.z + a.nz * 22), 1 - Math.exp(-2 * dt));
      camera.lookAt(b.x, 0, b.z);
      return;
    }
    const dist = 9.5, alt = 4.2;
    const desejada = new THREE.Vector3(alvo.x - Math.sin(alvo.a) * dist, alt, alvo.z - Math.cos(alvo.a) * dist);
    camera.position.lerp(desejada, 1 - Math.exp(-7 * dt));
    if (tremor > 0) {
      camera.position.x += (Math.random() - 0.5) * tremor;
      camera.position.y += (Math.random() - 0.5) * tremor * 0.6;
      tremor = Math.max(0, tremor - dt * 1.6);
    }
    camera.lookAt(alvo.x + Math.sin(alvo.a) * 5, 1.2, alvo.z + Math.cos(alvo.a) * 5);
    const turbo = meu && agora < meu.turboAte;
    const fov = turbo ? fovBase + 12 : fovBase;
    if (Math.abs(camera.fov - fov) > 0.2) { camera.fov += (fov - camera.fov) * (1 - Math.exp(-5 * dt)); camera.updateProjectionMatrix(); }
  }

  function desenharHud(agora) {
    const correndo = e.fase === 'contagem' || e.fase === 'corrida';
    modoCorrida(correndo && !!meu);
    if (controles) controles.hidden = !correndo || !meu;
    hud.hidden = !correndo;
    if (toque) hud.querySelector('.kart-ajuda').hidden = !meu || (e.fase === 'corrida' && agoraServidor() > e.inicio + 5000);
    minimapa.hidden = !correndo;
    let texto = '', classe = 'kart-centro';
    if (e.fase === 'contagem' || (e.fase === 'corrida' && agoraServidor() < e.inicio + 900)) {
      const falta = e.inicio - agoraServidor();
      const seg = Math.ceil(falta / 1000);
      texto = falta > 3000 ? 'Prepare-se!' : falta > 0 ? String(seg) : 'JÁ!';
      classe += ' contagem' + (falta <= 0 ? ' ja' : '');
      if (seg !== ultimoSegundo && seg <= 3) {
        ultimoSegundo = seg;
        Som.tocar('bip', seg <= 0);
      }
    } else if (meu && meu.contramaoDesde && agora - meu.contramaoDesde > 1200) {
      texto = 'CONTRAMÃO!';
      classe += ' contramao';
    } else if (mensagem.ate > agora) {
      texto = mensagem.texto;
      classe += ' mensagem ' + mensagem.classe;
    } else if (e.fase === 'corrida' && !meu) {
      texto = 'Assistindo a corrida';
      classe += ' assistindo';
    }
    if (centro.textContent !== texto) centro.textContent = texto;
    if (centro.className !== classe) centro.className = classe;
    centro.hidden = !texto || !correndo;
    if (!correndo) return;
    const tempo = e.fase === 'corrida' ? Math.max(0, agoraServidor() - e.inicio) : 0;
    hud.querySelector('.kart-tempo').textContent = formatarTempo(tempo);
    const item = hud.querySelector('.kart-item');
    if (meu) {
      const { pos, total } = minhaPosicao();
      hud.querySelector('.kart-volta').textContent = `Volta ${Math.min(meu.volta + 1, e.voltas)}/${e.voltas}`;
      const elPos = hud.querySelector('.kart-pos');
      const txtPos = meu.terminou ? 'Chegou!' : `${pos}º`;
      if (elPos.textContent !== txtPos) elPos.innerHTML = meu.terminou ? 'Chegou!' : `${pos}º<small>/${total}</small>`;
      hud.querySelector('.kart-melhor').textContent = meu.melhor ? 'Melhor volta ' + formatarTempo(meu.melhor) : '';
      hud.querySelector('.kart-vel').textContent = `${Math.round(Math.abs(meu.v) * 3.6)} km/h`;
      item.hidden = false;
      let chave = meu.roleta ? 'roleta' + Math.floor(agora / 80) : (meu.item || '') + meu.cargas;
      if (chave !== itemDesenhado) {
        itemDesenhado = chave;
        const caixaItem = hud.querySelector('.kart-item-caixa');
        const nomeItem = hud.querySelector('.kart-item-nome');
        const mostrar = meu.roleta ? LISTA_ITENS[Math.floor(agora / 80) % LISTA_ITENS.length] : meu.item;
        caixaItem.replaceChildren();
        item.classList.toggle('tem', !!mostrar);
        item.classList.toggle('girando', !!meu.roleta);
        if (mostrar) {
          caixaItem.append(icone(ITENS[mostrar].icone, 'kart-item-ic ' + mostrar));
          if (mostrar === 'turbo3' && !meu.roleta) caixaItem.append(criarEl('b', 'kart-cargas', 'x' + meu.cargas));
        }
        nomeItem.textContent = meu.roleta ? '' : meu.item ? ITENS[meu.item].nome + (toque ? '' : ' · Espaço') : '';
      }
    } else {
      hud.querySelector('.kart-volta').textContent = '';
      hud.querySelector('.kart-pos').textContent = '';
      hud.querySelector('.kart-vel').textContent = '';
      hud.querySelector('.kart-melhor').textContent = '';
      item.hidden = true;
    }
    if (agora - ultimoRank > 300) {
      ultimoRank = agora;
      const ol = hud.querySelector('.kart-rank');
      ol.replaceChildren();
      classificacao().forEach((c, i) => {
        const li = criarEl('li', c.id === eu ? 'sou-eu' : '');
        const bola = criarEl('i', 'kart-rank-cor');
        bola.style.background = c.cor;
        li.append(criarEl('b', '', String(i + 1)), avatarCorredor(c, 30), textoSpan(c.nome), bola);
        ol.append(li);
      });
    }
  }

  function desenharMinimapa() {
    if (minimapa.hidden) return;
    const A = pista.amostras;
    if (!mmCache) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const a of A) { minX = Math.min(minX, a.x); maxX = Math.max(maxX, a.x); minZ = Math.min(minZ, a.z); maxZ = Math.max(maxZ, a.z); }
      const s = Math.min((minimapa.width - 30) / (maxX - minX), (minimapa.height - 30) / (maxZ - minZ));
      mmCache = { s, ox: 15 - minX * s + (minimapa.width - 30 - (maxX - minX) * s) / 2, oz: 15 - minZ * s + (minimapa.height - 30 - (maxZ - minZ) * s) / 2 };
    }
    const { s, ox, oz } = mmCache;
    const P = (x, z) => [ox + x * s, oz + z * s];
    if (!mmFundo) { // o traçado da pista não muda: desenha uma vez e guarda
      mmFundo = document.createElement('canvas');
      mmFundo.width = minimapa.width; mmFundo.height = minimapa.height;
      const g = mmFundo.getContext('2d');
      g.lineJoin = 'round';
      g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 10;
      g.beginPath(); A.forEach((a, i) => { const [x, y] = P(a.x, a.z); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.stroke();
      g.strokeStyle = pista.def.tema.portico; g.lineWidth = 5; g.stroke();
      const [lx, ly] = P(A[0].x, A[0].z);
      g.fillStyle = '#fff'; g.fillRect(lx - 3, ly - 3, 6, 6);
    }
    mm.clearRect(0, 0, minimapa.width, minimapa.height);
    mm.drawImage(mmFundo, 0, 0);
    for (const p of projeteis.values()) {
      const [x, y] = P(p.malha.position.x, p.malha.position.z);
      mm.fillStyle = '#8cc63f';
      mm.beginPath(); mm.arc(x, y, 3, 0, Math.PI * 2); mm.fill();
    }
    const desenhar = (c, x, z, r, destaque) => {
      const [px, py] = P(x, z);
      const img = c.bot ? imagemBot(c.nome, c.cor).canvas : imagemAvatarJogo(c.nome).canvas;
      mm.save();
      mm.beginPath(); mm.arc(px, py, r + 2, 0, Math.PI * 2);
      mm.fillStyle = destaque ? '#fff' : c.cor; mm.fill();
      mm.beginPath(); mm.arc(px, py, r, 0, Math.PI * 2); mm.clip();
      mm.drawImage(img, px - r, py - r, r * 2, r * 2);
      mm.restore();
      if (chule && chule.alvo === c.id) {
        mm.strokeStyle = '#ff5d6c'; mm.lineWidth = 2;
        mm.beginPath(); mm.arc(px, py, r + 5, 0, Math.PI * 2); mm.stroke();
      }
    };
    for (const c of e.corredores) {
      if (c.id === eu) continue;
      const r = remotos.get(c.id);
      if (r) desenhar(c, r.grupo.position.x, r.grupo.position.z, 7, false);
    }
    if (meu) {
      const c = e.corredores.find((x) => x.id === eu);
      if (c) desenhar(c, meu.x, meu.z, 9, true);
    }
  }

  function avatares() {
    if (!THREE || !renderer) return;
    const trocar = (k, nome) => {
      if (k.bot) return;
      const velha = k.cabeca.material.map;
      k.cabeca.material.map = texturaCabeca(nome, false, k.cor);
      k.cabeca.material.needsUpdate = true;
      if (velha) velha.dispose();
    };
    if (meu) trocar(meu.malha, meuNome);
    for (const r of remotos.values()) trocar(r, r.nome);
    if (e && !painel.hidden) desenharPainel();
  }

  return { titulo: 'Bola Kart', icone: 'kart', trilha: 'kart', deitado: true, montar, atualizar, evento, posRemota, avatares, desmontar };
})();
