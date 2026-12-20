'use strict';
// FUT DOS BOLA — tela do jogo (estilo Bobble League)

MODULOS_JOGO.bola = (() => {
  const COR = { verde: '#7fdc1f', roxo: '#a55eea' };
  const NOME = { verde: 'Verde', roxo: 'Roxo' };
  const MARGEM_X = 80;
  const MARGEM_Y = 40;
  const SETA_MAX = 190; // tamanho da seta em força máxima (unidades do campo)

  let raiz, canvas, ctx2d, barra, lobby, e = null, raf = null;
  let anim = null;        // { quadros, inicio, gol, jogadas }
  let arrastando = null;  // { peca, dx, dy }
  let golMostrado = 0;
  let confetes = [];
  let escala = 1, offX = 0, offY = 0;
  let observador = null;

  function montar(el) {
    raiz = criarEl('div', 'fut');
    barra = criarEl('div', 'fut-barra');
    const area = criarEl('div', 'fut-area');
    canvas = criarEl('canvas', 'fut-canvas');
    lobby = criarEl('div', 'fut-lobby');
    area.append(canvas, lobby);
    raiz.append(barra, area);
    el.append(raiz);
    ctx2d = canvas.getContext('2d');
    canvas.addEventListener('pointerdown', apertar);
    canvas.addEventListener('pointermove', mover);
    canvas.addEventListener('pointerup', soltar);
    canvas.addEventListener('pointercancel', () => (arrastando = null));
    canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
    observador = new ResizeObserver(redimensionar);
    observador.observe(area);
    raf = requestAnimationFrame(quadro);
  }

  function desmontar() {
    cancelAnimationFrame(raf);
    if (observador) observador.disconnect();
    raiz = null;
  }

  function atualizar(estado) {
    const fasAntes = e && e.fase;
    e = estado;
    e.pecas.forEach((p) => p.donoNome && imagemAvatar(p.donoNome));
    if (fasAntes !== 'mirando') arrastando = null;
    if (!fasAntes) redimensionar();
    desenharBarra();
    desenharLobby();
  }

  function evento(nome, d) {
    if (nome !== 'bola-sim') return;
    anim = { quadros: d.quadros, inicio: performance.now() + 700, gol: d.gol, jogadas: d.jogadas };
    golMostrado = 0;
    arrastando = null;
  }

  // ---------- Barra de cima ----------
  function desenharBarra() {
    barra.replaceChildren();
    const placar = criarEl('div', 'fut-placar');
    placar.append(
      criarEl('span', 'fut-time verde', NOME.verde), criarEl('b', 'fut-gols', `${e.placar.verde} x ${e.placar.roxo}`), criarEl('span', 'fut-time roxo', NOME.roxo),
    );
    barra.append(placar);
    const status = criarEl('div', 'fut-status');
    if (e.fase === 'mirando') {
      const ativos = e.jogadores.filter((j) => j.time);
      const prontos = ativos.filter((j) => j.pronto).length;
      if (e.meuTime) {
        status.append(criarEl('span', '', '🎯 Arraste a partir dos SEUS bonecos para mirar'));
        const eu_ = e.jogadores.find((j) => j.id === eu);
        const bt = criarEl('button', eu_ && eu_.pronto ? 'secundario' : 'primario', eu_ && eu_.pronto ? '✓ Pronto (cancelar)' : 'Pronto!');
        bt.type = 'button';
        bt.onclick = () => acaoJogo('pronto');
        status.append(bt);
      } else {
        status.append(criarEl('span', '', '👀 Assistindo'));
      }
      status.append(criarEl('span', 'fut-prontos', `${prontos}/${ativos.length} prontos`));
      status.append(criarEl('span', 'fut-relogio', ''));
    } else if (e.fase === 'animando') {
      status.append(criarEl('span', '', '⚽ Lá vai a jogada!'));
    } else if (e.fase === 'fim') {
      status.append(criarEl('b', 'fut-vencedor ' + e.vencedor, `🏆 Time ${NOME[e.vencedor]} venceu!`));
      const bt = criarEl('button', 'primario', 'Jogar de novo');
      bt.type = 'button';
      bt.onclick = () => acaoJogo('comecar');
      status.append(bt);
    } else {
      status.append(criarEl('span', '', `Primeiro a fazer ${e.meta} gols vence`));
    }
    barra.append(status);
  }

  function desenharLobby() {
    lobby.hidden = e.fase !== 'lobby';
    if (lobby.hidden) return;
    lobby.replaceChildren();
    const caixa = criarEl('div', 'fut-caixa');
    caixa.append(criarEl('h3', 'titulo-gosma', 'Escolha seu time'));
    caixa.append(criarEl('p', 'sub', 'Cada time tem 3 bonecos. Com mais gente no time, os bonecos são divididos entre vocês.'));
    const cols = criarEl('div', 'fut-cols');
    for (const time of ['verde', 'roxo']) {
      const col = criarEl('div', 'fut-col ' + time);
      col.append(criarEl('h4', '', 'Time ' + NOME[time]));
      const ul = criarEl('ul', 'det-lista');
      const membros = e.jogadores.filter((j) => j.time === time);
      membros.forEach((j) => {
        const li = criarEl('li', j.id === eu ? 'sou-eu' : '');
        li.append(elAvatar(j.nome, 20), textoSpan(j.nome));
        ul.append(li);
      });
      if (!membros.length) ul.append(criarEl('li', 'vazio', 'ninguém ainda'));
      const bt = criarEl('button', 'det-bt ' + time, e.meuTime === time ? '✓ Você está aqui' : 'Entrar no time ' + NOME[time]);
      bt.type = 'button';
      bt.onclick = () => acaoJogo('time', { time });
      col.append(ul, bt);
      cols.append(col);
    }
    caixa.append(cols);
    caixa.append(criarEl('p', 'sub', 'Como jogar: arraste a partir dos seus bonecos para mirar (quanto maior a seta, mais forte). Todos miram ao mesmo tempo, sem ver a mira do adversário. Depois clique em Pronto!'));
    const comecar = criarEl('button', 'primario', '▶ Começar partida');
    comecar.type = 'button';
    comecar.onclick = () => acaoJogo('comecar');
    caixa.append(comecar);
    lobby.append(caixa);
  }

  // ---------- Coordenadas ----------
  function redimensionar() {
    if (!canvas || !e) return;
    const area = canvas.parentElement;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = area.clientWidth * dpr;
    canvas.height = area.clientHeight * dpr;
    canvas.style.width = area.clientWidth + 'px';
    canvas.style.height = area.clientHeight + 'px';
    const L = e.campo.L + MARGEM_X * 2;
    const A = e.campo.A + MARGEM_Y * 2;
    escala = Math.min(canvas.width / L, canvas.height / A);
    offX = (canvas.width - e.campo.L * escala) / 2;
    offY = (canvas.height - e.campo.A * escala) / 2;
  }
  function paraCampo(ev) {
    const r = canvas.getBoundingClientRect();
    const dpr = canvas.width / r.width;
    return { x: ((ev.clientX - r.left) * dpr - offX) / escala, y: ((ev.clientY - r.top) * dpr - offY) / escala };
  }

  // ---------- Mira ----------
  function minhaPecaEm(p) {
    if (!e || e.fase !== 'mirando' || anim) return null;
    return e.pecas.find((pc) => pc.dono === eu && Math.hypot(pc.x - p.x, pc.y - p.y) < e.campo.R_PECA + 12);
  }
  function apertar(ev) {
    const pc = minhaPecaEm(paraCampo(ev));
    if (!pc) return;
    canvas.setPointerCapture(ev.pointerId);
    arrastando = { peca: pc.id, x0: pc.x, y0: pc.y, dx: 0, dy: 0 };
  }
  function mover(ev) {
    const p = paraCampo(ev);
    if (!arrastando) {
      canvas.style.cursor = minhaPecaEm(p) ? 'grab' : 'default';
      return;
    }
    let dx = (p.x - arrastando.x0) / SETA_MAX;
    let dy = (p.y - arrastando.y0) / SETA_MAX;
    const t = Math.hypot(dx, dy);
    if (t > 1) { dx /= t; dy /= t; }
    arrastando.dx = dx;
    arrastando.dy = dy;
  }
  function soltar() {
    if (!arrastando) return;
    const { peca, dx, dy } = arrastando;
    acaoJogo('mirar', { peca, dx, dy }); // seta minúscula = apagar a mira
    const local = e.jogadas.filter((j) => j.peca !== peca);
    if (Math.hypot(dx, dy) >= 0.04) local.push({ peca, dx, dy });
    e.jogadas = local;
    arrastando = null;
  }

  // ---------- Desenho do campo ----------
  function quadro(agora) {
    raf = requestAnimationFrame(quadro);
    if (!e || !canvas.width) {
      if (e) redimensionar();
      return;
    }
    const g = ctx2d;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(escala, 0, 0, escala, offX, offY);
    desenharCampo(g);

    // posições: da animação ou do estado
    let bola = e.bola;
    let pos = new Map(e.pecas.map((p) => [p.id, p]));
    let mostrarSetas = e.fase === 'mirando' ? e.jogadas : [];
    if (anim) {
      const t = agora - anim.inicio;
      const i = t < 0 ? 0 : Math.min(anim.quadros.length - 1, Math.floor(t / (1000 / 30)));
      const q = anim.quadros[i];
      bola = { x: q[0], y: q[1] };
      pos = new Map(e.pecas.map((p, k) => [p.id, { ...p, x: q[2 + k * 2], y: q[3 + k * 2] }]));
      if (t < 0) {
        mostrarSetas = anim.jogadas; // revela a mira de todo mundo antes da jogada
      } else {
        if (anim.gol && !golMostrado && (bola.x < -e.campo.R_BOLA || bola.x > e.campo.L + e.campo.R_BOLA)) {
          golMostrado = agora;
          soltarConfete(anim.gol, bola);
        }
        if (i >= anim.quadros.length - 1 && t > anim.quadros.length * (1000 / 30) + (anim.gol ? 2600 : 700)) anim = null;
      }
    }

    // setas
    for (const s of mostrarSetas) {
      const p = pos.get(s.peca);
      if (p && !(arrastando && arrastando.peca === s.peca)) desenharSeta(g, p, s.dx, s.dy, COR[p.time], 0.75);
    }
    if (arrastando) {
      const p = pos.get(arrastando.peca);
      if (p) desenharSeta(g, p, arrastando.dx, arrastando.dy, '#fff', 1);
    }

    // peças
    for (const p of pos.values()) desenharPeca(g, p, agora);
    desenharBola(g, bola);
    desenharConfetes(g);

    if (golMostrado && agora - golMostrado < 2400) desenharGol(g, agora - golMostrado);
    if (e.fase === 'mirando' && !anim) atualizarRelogio();
  }

  function desenharCampo(g) {
    const { L, A, GOL_Y1, GOL_Y2, FUNDO_GOL } = e.campo;
    // gramado com listras de gosma
    for (let i = 0; i < 10; i++) {
      g.fillStyle = i % 2 ? '#2f6b12' : '#2a6010';
      g.fillRect((L / 10) * i, 0, L / 10 + 1, A);
    }
    // manchas
    g.fillStyle = 'rgba(194,255,74,0.06)';
    [[180, 120, 60], [760, 460, 80], [520, 80, 40], [300, 500, 55]].forEach(([x, y, r]) => {
      g.beginPath(); g.ellipse(x, y, r, r * 0.6, 0.4, 0, Math.PI * 2); g.fill();
    });
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 4;
    g.strokeRect(0, 0, L, A);
    g.beginPath(); g.moveTo(L / 2, 0); g.lineTo(L / 2, A); g.stroke();
    g.beginPath(); g.arc(L / 2, A / 2, 80, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath(); g.arc(L / 2, A / 2, 5, 0, Math.PI * 2); g.fill();
    g.strokeRect(0, A / 2 - 150, 140, 300);
    g.strokeRect(L - 140, A / 2 - 150, 140, 300);
    // gols
    for (const [x, time] of [[-FUNDO_GOL, 'verde'], [L, 'roxo']]) {
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.fillRect(x, GOL_Y1, FUNDO_GOL, GOL_Y2 - GOL_Y1);
      g.strokeStyle = 'rgba(255,255,255,0.25)';
      g.lineWidth = 1.5;
      for (let yy = GOL_Y1; yy <= GOL_Y2; yy += 14) { g.beginPath(); g.moveTo(x, yy); g.lineTo(x + FUNDO_GOL, yy); g.stroke(); }
      for (let xx = x; xx <= x + FUNDO_GOL; xx += 12) { g.beginPath(); g.moveTo(xx, GOL_Y1); g.lineTo(xx, GOL_Y2); g.stroke(); }
      g.strokeStyle = COR[time];
      g.lineWidth = 5;
      g.strokeRect(x, GOL_Y1, FUNDO_GOL, GOL_Y2 - GOL_Y1);
    }
    g.fillStyle = '#fff';
    for (const [x, y] of [[0, GOL_Y1], [0, GOL_Y2], [L, GOL_Y1], [L, GOL_Y2]]) {
      g.beginPath(); g.arc(x, y, e.campo.R_TRAVE, 0, Math.PI * 2); g.fill();
    }
  }

  function desenharSeta(g, p, dx, dy, cor, alfa) {
    const fx = p.x + dx * SETA_MAX;
    const fy = p.y + dy * SETA_MAX;
    const ang = Math.atan2(dy, dx);
    g.save();
    g.globalAlpha = alfa;
    g.strokeStyle = cor;
    g.fillStyle = cor;
    g.lineWidth = 7;
    g.lineCap = 'round';
    g.setLineDash([14, 10]);
    g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(fx, fy); g.stroke();
    g.setLineDash([]);
    g.beginPath();
    g.moveTo(fx + Math.cos(ang) * 16, fy + Math.sin(ang) * 16);
    g.lineTo(fx + Math.cos(ang + 2.4) * 16, fy + Math.sin(ang + 2.4) * 16);
    g.lineTo(fx + Math.cos(ang - 2.4) * 16, fy + Math.sin(ang - 2.4) * 16);
    g.closePath(); g.fill();
    g.restore();
  }

  function desenharPeca(g, p, agora) {
    const r = e.campo.R_PECA;
    const meu = p.dono === eu && e.fase === 'mirando' && !anim;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath(); g.ellipse(p.x + 4, p.y + 7, r, r * 0.8, 0, 0, Math.PI * 2); g.fill();
    if (meu) {
      g.strokeStyle = 'rgba(255,255,255,' + (0.45 + 0.35 * Math.sin(agora / 200)) + ')';
      g.lineWidth = 4;
      g.beginPath(); g.arc(p.x, p.y, r + 9, 0, Math.PI * 2); g.stroke();
    }
    g.fillStyle = COR[p.time];
    g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill();
    if (p.donoNome) {
      g.save();
      g.beginPath(); g.arc(p.x, p.y, r - 5, 0, Math.PI * 2); g.clip();
      g.drawImage(imagemAvatar(p.donoNome).canvas, p.x - r + 5, p.y - r + 5, (r - 5) * 2, (r - 5) * 2);
      g.restore();
    } else {
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.beginPath(); g.arc(p.x, p.y, r - 5, 0, Math.PI * 2); g.fill();
    }
    if (p.donoNome) {
      g.font = 'bold 15px Nunito, sans-serif';
      g.textAlign = 'center';
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(0,0,0,0.7)';
      g.strokeText(p.donoNome, p.x, p.y + r + 18);
      g.fillStyle = '#fff';
      g.fillText(p.donoNome, p.x, p.y + r + 18);
    }
    g.restore();
  }

  function desenharBola(g, b) {
    const r = e.campo.R_BOLA;
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath(); g.ellipse(b.x + 3, b.y + 5, r, r * 0.8, 0, 0, Math.PI * 2); g.fill();
    const grad = g.createRadialGradient(b.x - 5, b.y - 5, 2, b.x, b.y, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#cfd8c4');
    g.fillStyle = grad;
    g.beginPath(); g.arc(b.x, b.y, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#222';
    g.beginPath(); g.arc(b.x, b.y, 4.5, 0, Math.PI * 2); g.fill();
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      g.beginPath(); g.arc(b.x + Math.cos(a) * 10, b.y + Math.sin(a) * 10, 2.6, 0, Math.PI * 2); g.fill();
    }
  }

  function soltarConfete(time, b) {
    for (let i = 0; i < 90; i++) {
      confetes.push({
        x: b.x, y: b.y, vx: (Math.random() - 0.5) * 22, vy: (Math.random() - 0.9) * 18,
        cor: Math.random() < 0.6 ? COR[time] : '#fff', vida: 90 + Math.random() * 40,
      });
    }
  }
  function desenharConfetes(g) {
    confetes = confetes.filter((c) => c.vida-- > 0);
    for (const c of confetes) {
      c.x += c.vx; c.y += c.vy; c.vy += 0.5; c.vx *= 0.98;
      g.fillStyle = c.cor;
      g.fillRect(c.x, c.y, 7, 7);
    }
  }

  function desenharGol(g, t) {
    const { L, A } = e.campo;
    const s = 1 + Math.sin(Math.min(t / 300, 1) * Math.PI) * 0.25;
    g.save();
    g.translate(L / 2, A / 2);
    g.scale(s, s);
    g.font = '120px Creepster, Impact, fantasy';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 10;
    g.strokeStyle = '#000';
    g.strokeText('GOOOL!', 0, 0);
    g.fillStyle = anim ? COR[anim.gol] : '#c2ff4a';
    g.fillText('GOOOL!', 0, 0);
    g.restore();
  }

  function atualizarRelogio() {
    const el = barra.querySelector('.fut-relogio');
    if (!el) return;
    const s = Math.max(0, Math.ceil((e.fimMira - agoraServidor()) / 1000));
    el.textContent = `⏱ ${s}s`;
    el.classList.toggle('urgente', s <= 5);
  }

  return { titulo: '⚽ Fut dos Bola', montar, atualizar, evento, desmontar };
})();
