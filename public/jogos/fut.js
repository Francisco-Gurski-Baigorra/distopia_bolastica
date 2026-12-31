'use strict';
// FUT DOS BOLA — tela do jogo

MODULOS_JOGO.bola = (() => {
  const COR = { laranja: '#ff8a3d', azul: '#3fa3ff' };
  const COR_ESCURA = { laranja: '#a84a12', azul: '#1d5a9e' };
  const NOME = { laranja: 'Laranja', azul: 'Azul' };
  const MARGEM_X = 80;
  const MARGEM_Y = 46;
  const SETA_MAX = 190; // tamanho da seta em força máxima (unidades do campo)
  const MS_QUADRO = 1000 / 30;

  let raiz, canvas, ctx2d, barra, lobby, area, acoesPeca;
  let e = null, raf = null;
  let anim = null;        // { quadros, inicio, gol, jogadas, muralhas, impactos, golIdx, sons: Set }
  let arrastando = null;  // { peca, x0, y0, dx, dy, moveu }
  let selecionada = null; // id da peça com o menu de poderes aberto
  let tipoLocal = {};     // peça -> 'normal' | 'super' (escolha local antes de mirar)
  let golMostrado = 0;
  let confetes = [];
  let escala = 1, offX = 0, offY = 0, dpr = 1;
  let giro = 0; // tela em pé: o campo gira (1 ou -1) para ficar grande, com o seu gol embaixo
  let observador = null;
  let ultimoSegundo = null;
  let campoPronto = null, campoChave = ''; // o campo já desenhado (ver desenharCampoPronto)
  let relogio = 0, ultimoDesenho = 0, mudou = true;

  function montar(el) {
    raiz = criarEl('div', 'fut');
    barra = criarEl('div', 'fut-barra');
    area = criarEl('div', 'fut-area');
    canvas = criarEl('canvas', 'fut-canvas');
    lobby = criarEl('div', 'fut-lobby');
    acoesPeca = criarEl('div', 'fut-acoes-peca');
    acoesPeca.hidden = true;
    area.append(canvas, acoesPeca, lobby);
    raiz.append(barra, area);
    el.append(raiz);
    ctx2d = canvas.getContext('2d');
    canvas.addEventListener('pointerdown', apertar);
    canvas.addEventListener('pointermove', mover);
    canvas.addEventListener('pointerup', soltar);
    canvas.addEventListener('pointercancel', () => (arrastando = null));
    canvas.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      const pc = minhaPecaEm(paraCampo(ev));
      if (pc) alternarMuralha(pc.id);
    });
    observador = new ResizeObserver(redimensionar);
    observador.observe(area);
    acordar();
  }

  function desmontar() {
    clearTimeout(relogio);
    cancelAnimationFrame(raf);
    if (observador) observador.disconnect();
    raiz = campoPronto = null;
    campoChave = '';
  }

  // ---------- Quando desenhar ----------
  // Só redesenha o que precisa: liso com a jogada rolando ou enquanto você mira, uns 24 quadros por segundo na hora
  // de pensar, e quase nada no lobby ou com o jogo escondido. (Antes era o tempo todo, na velocidade do monitor.)
  const aVista = () => !$('#area-jogo').hidden && (!window.Cel?.ativo || Cel.tela() === 'call');
  function pausaEntreQuadros() {
    if (!aVista()) return 500;
    if (anim || arrastando || confetes.length) return 13;
    if (e && e.fase === 'mirando') return 41;
    return mudou ? 0 : 1000;
  }
  function acordar() {
    clearTimeout(relogio);
    cancelAnimationFrame(raf);
    mudou = true;
    raf = requestAnimationFrame(quadro);
  }
  function proximoQuadro(agora) {
    const falta = pausaEntreQuadros() - (performance.now() - agora);
    if (falta > 24) relogio = setTimeout(() => { raf = requestAnimationFrame(quadro); }, falta - 10);
    else raf = requestAnimationFrame(quadro);
  }

  function atualizar(estado) {
    const fasAntes = e && e.fase;
    e = estado;
    e.pecas.forEach((p) => p.donoNome && imagemAvatar(p.donoNome));
    if (e.fase !== 'mirando') { arrastando = null; selecionada = null; }
    if (fasAntes !== 'mirando' && e.fase === 'mirando') { tipoLocal = {}; ultimoSegundo = null; }
    if (!fasAntes || (giro && fasAntes !== e.fase)) redimensionar(); // (o campo em pé vira conforme o seu time)
    desenharBarra();
    desenharLobby();
    desenharAcoesPeca();
    acordar();
  }

  function evento(nome, d) {
    if (nome === 'bola-inicio') {
      Som.tocar('apito', true);
      return;
    }
    if (nome !== 'bola-sim') return;
    let golIdx = -1;
    if (d.gol) golIdx = d.quadros.findIndex((q) => q[0] < -e.campo.R_BOLA || q[0] > e.campo.L + e.campo.R_BOLA);
    anim = { ...d, inicio: performance.now() + 700, golIdx, sons: new Set() };
    golMostrado = 0;
    arrastando = null;
    selecionada = null;
    desenharAcoesPeca();
    Som.tocar('apito', false);
    acordar();
  }

  // ---------- Barra de cima ----------
  function pilhaAvatares(time) {
    const p = criarEl('span', 'fut-pilha');
    e.jogadores.filter((j) => j.time === time).slice(0, 5).forEach((j) => {
      const a = elAvatarJogo(j.nome, 30);
      a.title = j.nome;
      if (j.pronto && e.fase === 'mirando') a.classList.add('pronto');
      p.append(a);
    });
    return p;
  }

  function desenharBarra() {
    barra.replaceChildren();
    const placar = criarEl('div', 'fut-placar');
    placar.append(
      pilhaAvatares('laranja'),
      criarEl('span', 'fut-time laranja titulo', NOME.laranja),
      criarEl('b', 'fut-gols laranja', String(e.placar.laranja)),
      criarEl('span', 'fut-x', 'x'),
      criarEl('b', 'fut-gols azul', String(e.placar.azul)),
      criarEl('span', 'fut-time azul titulo', NOME.azul),
      pilhaAvatares('azul'),
    );
    barra.append(placar);
    const status = criarEl('div', 'fut-status');
    if (e.fase === 'mirando') {
      const ativos = e.jogadores.filter((j) => j.time);
      const prontos = ativos.filter((j) => j.pronto).length;
      const rel = criarEl('span', 'fut-relogio');
      rel.append(icone('timer'), criarEl('b', '', ''));
      status.append(rel);
      if (e.meuTime) {
        if (e.usos) {
          const poderes = criarEl('span', 'fut-poderes');
          const sp = criarEl('span', 'fut-poder' + (e.usos.super ? '' : ' esgotado'));
          sp.title = 'Super chutes que seu time ainda pode usar';
          sp.append(icone('zap'), textoSpan(String(e.usos.super)));
          const mu = criarEl('span', 'fut-poder' + (e.usos.muralha ? '' : ' esgotado'));
          mu.title = 'Muralhas que seu time ainda pode usar';
          mu.append(icone('shield'), textoSpan(String(e.usos.muralha)));
          poderes.append(sp, mu);
          status.append(poderes);
        }
        const euJ = e.jogadores.find((j) => j.id === eu);
        const pronto = euJ && euJ.pronto;
        const bt = botaoIcone(pronto ? 'check' : 'circle-play', pronto ? 'Pronto (cancelar)' : 'Pronto!', pronto ? 'secundario' : 'primario');
        bt.onclick = () => { Som.tocar('clique'); acaoJogo('pronto'); };
        status.append(bt);
      } else {
        const v = criarEl('span', 'fut-dica');
        v.append(icone('eye'), document.createTextNode(' Assistindo'));
        status.append(v);
      }
      status.append(criarEl('span', 'fut-prontos', `${prontos}/${ativos.length} prontos`));
    } else if (e.fase === 'animando') {
      const s = criarEl('span', 'fut-dica');
      s.append(icone('bola'), document.createTextNode(' Lá vai a jogada!'));
      status.append(s);
    } else if (e.fase === 'fim') {
      const b = criarEl('b', 'fut-vencedor ' + e.vencedor);
      b.append(icone('trophy'), document.createTextNode(` Time ${NOME[e.vencedor]} venceu!`));
      status.append(b);
    } else {
      status.append(criarEl('span', 'fut-dica', `Primeiro a fazer ${e.meta} gols vence`));
    }
    barra.append(status);
  }

  function desenharLobby() {
    lobby.hidden = e.fase !== 'lobby' && e.fase !== 'fim';
    if (lobby.hidden) return;
    lobby.replaceChildren();
    const caixa = criarEl('div', 'fut-caixa');
    if (e.fase === 'fim') {
      const r = criarEl('div', 'fut-resultado ' + e.vencedor);
      r.append(icone('trophy'), criarEl('b', 'titulo', `Time ${NOME[e.vencedor]} venceu`), criarEl('span', 'fut-res-placar titulo', `${e.placar.laranja} x ${e.placar.azul}`));
      caixa.append(r);
    } else {
      caixa.append(criarEl('h3', 'titulo', 'Escolha seu time'));
    }
    caixa.append(criarEl('p', 'sub', 'Cada time tem 3 bonecos. Com mais gente no time, os bonecos são divididos entre vocês (cada boneco mostra a foto do dono).'));
    const cols = criarEl('div', 'fut-cols');
    for (const time of ['laranja', 'azul']) {
      const col = criarEl('div', 'fut-col ' + time);
      col.append(criarEl('h4', 'titulo', 'Time ' + NOME[time]));
      const ul = criarEl('ul', 'det-lista');
      const membros = e.jogadores.filter((j) => j.time === time);
      membros.forEach((j) => {
        const li = criarEl('li', j.id === eu ? 'sou-eu' : '');
        li.append(elAvatarJogo(j.nome, 32), textoSpan(j.nome));
        ul.append(li);
      });
      if (!membros.length) ul.append(criarEl('li', 'vazio', 'ninguém ainda'));
      const aqui = e.meuTime === time;
      const bt = criarEl('button', 'bt-time ' + time);
      bt.type = 'button';
      bt.append(icone(aqui ? 'check' : 'user-plus'), document.createTextNode(aqui ? ' Você está aqui' : soDedo ? ' Entrar' : ' Entrar no time ' + NOME[time]));
      bt.onclick = () => acaoJogo('time', { time });
      col.append(ul, bt);
      cols.append(col);
    }
    caixa.append(cols);
    const opcoes = criarEl('div', 'fut-opcoes');
    const grupo = (rotulo, lista, atual, chave, fmt) => {
      const g = criarEl('div', 'fut-grupo');
      g.append(criarEl('span', 'det-rotulo', rotulo));
      lista.forEach((v) => {
        const b = criarEl('button', 'chip' + (v === atual ? ' ativa' : ''), fmt(v));
        b.type = 'button';
        b.onclick = () => acaoJogo('opcoes', { meta: chave === 'meta' ? v : e.meta, tempo: chave === 'tempo' ? v : e.tempoMira });
        g.append(b);
      });
      return g;
    };
    opcoes.append(grupo('Gols para vencer', e.opcoes.metas, e.meta, 'meta', (v) => `${v} gols`));
    opcoes.append(grupo('Tempo para mirar', e.opcoes.tempos, e.tempoMira, 'tempo', (v) => `${v}s`));
    caixa.append(opcoes);
    const regras = criarEl('ul', 'fut-regras');
    [['move', 'Arraste a partir dos seus bonecos para mirar. Quanto maior a seta, mais forte.'],
      ['eye-off', 'Todo mundo mira ao mesmo tempo, sem ver a mira do adversário.'],
      ['zap', `Super chute: ${soDedo ? 'toque' : 'clique'} no boneco e ative. Bem mais forte (3 por partida).`],
      ['shield', 'Muralha: o boneco fica parado e vira uma parede nessa rodada (3 por partida).' + (soDedo ? '' : ' Atalho: botão direito.')],
    ].forEach(([ic, t]) => {
      const li = criarEl('li');
      li.append(icone(ic), textoSpan(t));
      regras.append(li);
    });
    caixa.append(regras);
    const botoes = criarEl('div', 'det-acoes-lobby');
    const sortear = botaoIcone('shuffle', 'Sortear times', 'secundario');
    sortear.onclick = () => acaoJogo('embaralhar');
    const comecar = botaoIcone(e.fase === 'fim' ? 'rotate-ccw' : 'circle-play', e.fase === 'fim' ? 'Jogar de novo' : 'Começar partida', 'primario');
    comecar.onclick = () => acaoJogo('comecar');
    botoes.append(sortear, comecar);
    caixa.append(botoes);
    lobby.append(caixa);
  }

  // ---------- Menu de poderes da peça ----------
  function desenharAcoesPeca() {
    if (!acoesPeca) return;
    const pc = selecionada && e && e.fase === 'mirando' && !anim && e.pecas.find((p) => p.id === selecionada && p.dono === eu);
    acoesPeca.hidden = !pc;
    if (!pc) return;
    acoesPeca.replaceChildren();
    const ehMuralha = e.muralhas.includes(pc.id);
    const jogada = e.jogadas.find((j) => j.peca === pc.id);
    const ehSuper = (jogada ? jogada.tipo : tipoLocal[pc.id]) === 'super';
    const sp = botaoIcone('zap', 'Super chute', 'fut-bt-poder' + (ehSuper ? ' ativo' : ''), 'Chute muito mais forte (gasta 1 do time quando a jogada acontece)');
    sp.disabled = ehMuralha || (!ehSuper && e.usos && e.usos.super <= 0);
    sp.onclick = () => alternarSuper(pc.id);
    const mu = botaoIcone('shield', 'Muralha', 'fut-bt-poder' + (ehMuralha ? ' ativo' : ''), 'O boneco não se mexe e vira uma parede nesta rodada');
    mu.disabled = !ehMuralha && e.usos && e.usos.muralha <= 0;
    mu.onclick = () => alternarMuralha(pc.id);
    const ap = botaoIcone('x', '', 'fut-bt-poder', 'Apagar a mira deste boneco');
    ap.disabled = !jogada;
    ap.onclick = () => { acaoJogo('mirar', { peca: pc.id, dx: 0, dy: 0 }); e.jogadas = e.jogadas.filter((j) => j.peca !== pc.id); desenharAcoesPeca(); };
    acoesPeca.append(sp, mu, ap);
    posicionarAcoes();
  }

  function posicionarAcoes() {
    if (acoesPeca.hidden || !selecionada) return;
    const pc = e.pecas.find((p) => p.id === selecionada);
    if (!pc) return;
    const [sx, sy] = paraTela(pc.x, pc.y).map((v) => v / dpr);
    const raio = (e.campo.R_PECA * escala) / dpr;
    const alto = acoesPeca.offsetHeight || 44;
    const acima = sy - raio - alto - 10 > 0;
    acoesPeca.style.left = Math.max(4, Math.min(area.clientWidth - acoesPeca.offsetWidth - 4, sx - acoesPeca.offsetWidth / 2)) + 'px';
    acoesPeca.style.top = (acima ? sy - raio - alto - 8 : sy + raio + 26) + 'px';
  }

  function alternarSuper(peca) {
    const jogada = e.jogadas.find((j) => j.peca === peca);
    const atual = jogada ? jogada.tipo : tipoLocal[peca] || 'normal';
    const novo = atual === 'super' ? 'normal' : 'super';
    tipoLocal[peca] = novo;
    if (jogada) {
      jogada.tipo = novo;
      acaoJogo('mirar', { peca, dx: jogada.dx, dy: jogada.dy, tipo: novo });
    }
    Som.tocar(novo === 'super' ? 'turbo' : 'clique');
    desenharAcoesPeca();
  }

  function alternarMuralha(peca) {
    acaoJogo('muralha', { peca });
    Som.tocar('escudo');
  }

  // ---------- Coordenadas ----------
  function redimensionar() {
    if (!canvas || !e) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = area.clientWidth * dpr;
    canvas.height = area.clientHeight * dpr;
    canvas.style.width = area.clientWidth + 'px';
    canvas.style.height = area.clientHeight + 'px';
    const L = e.campo.L + MARGEM_X * 2;
    const A = e.campo.A + MARGEM_Y * 2;
    giro = canvas.height > canvas.width * 1.05 ? (e.meuTime === 'azul' ? 1 : -1) : 0;
    const [larg, alt] = giro ? [A, L] : [L, A];
    escala = Math.min(canvas.width / larg, canvas.height / alt);
    offX = (canvas.width - (giro ? e.campo.A : e.campo.L) * escala) / 2;
    offY = (canvas.height - (giro ? e.campo.L : e.campo.A) * escala) / 2;
    posicionarAcoes();
    acordar(); // mudar o tamanho apaga o canvas
  }
  function paraCampo(ev) {
    const r = canvas.getBoundingClientRect();
    const k = canvas.width / r.width;
    const px = ((ev.clientX - r.left) * k - offX) / escala, py = ((ev.clientY - r.top) * k - offY) / escala;
    if (giro === 1) return { x: py, y: e.campo.A - px };
    if (giro === -1) return { x: e.campo.L - py, y: px };
    return { x: px, y: py };
  }
  // ponto do campo -> ponto do canvas
  function paraTela(x, y) {
    if (giro === 1) return [offX + (e.campo.A - y) * escala, offY + x * escala];
    if (giro === -1) return [offX + y * escala, offY + (e.campo.L - x) * escala];
    return [offX + x * escala, offY + y * escala];
  }
  // com o campo girado, fotos, nomes e textos continuam de pé
  function dePe(g, x, y) { if (giro) { g.translate(x, y); g.rotate((-giro * Math.PI) / 2); g.translate(-x, -y); } }

  // ---------- Mira ----------
  function minhaPecaEm(p) {
    if (!e || e.fase !== 'mirando' || anim) return null;
    const alcance = Math.max(e.campo.R_PECA + 12, soDedo ? (30 * dpr) / escala : 0); // dedo é mais grosso que o mouse
    const perto = e.pecas.filter((pc) => pc.dono === eu).map((pc) => [Math.hypot(pc.x - p.x, pc.y - p.y), pc]).sort((a, b) => a[0] - b[0])[0];
    return perto && perto[0] < alcance ? perto[1] : null;
  }
  function apertar(ev) {
    if (ev.button !== 0) return;
    const pc = minhaPecaEm(paraCampo(ev));
    if (!pc) {
      if (selecionada) { selecionada = null; desenharAcoesPeca(); }
      return;
    }
    if (e.muralhas.includes(pc.id)) {
      selecionada = pc.id;
      desenharAcoesPeca();
      return;
    }
    canvas.setPointerCapture(ev.pointerId);
    const ini = paraCampo(ev);
    // no dedo, conta a partir de onde encostou, e a força máxima fica sempre a uns 2 cm
    arrastando = { peca: pc.id, x0: soDedo ? ini.x : pc.x, y0: soDedo ? ini.y : pc.y, alcance: soDedo ? Math.max(SETA_MAX, (105 * dpr) / escala) : SETA_MAX, dx: 0, dy: 0, moveu: false };
    selecionada = pc.id;
    acoesPeca.hidden = true;
    acordar();
  }
  function mover(ev) {
    const p = paraCampo(ev);
    if (!arrastando) {
      canvas.style.cursor = minhaPecaEm(p) ? 'grab' : 'default';
      return;
    }
    let dx = (p.x - arrastando.x0) / arrastando.alcance;
    let dy = (p.y - arrastando.y0) / arrastando.alcance;
    const t = Math.hypot(dx, dy);
    if (t > 0.12) arrastando.moveu = true;
    if (t > 1) { dx /= t; dy /= t; }
    arrastando.dx = dx;
    arrastando.dy = dy;
  }
  function soltar() {
    if (!arrastando) return;
    const { peca, dx, dy, moveu } = arrastando;
    arrastando = null;
    acordar();
    if (moveu) {
      const antiga = e.jogadas.find((j) => j.peca === peca);
      const tipo = antiga ? antiga.tipo : tipoLocal[peca] || 'normal';
      acaoJogo('mirar', { peca, dx, dy, tipo });
      e.jogadas = e.jogadas.filter((j) => j.peca !== peca);
      e.jogadas.push({ peca, dx, dy, tipo });
    }
    desenharAcoesPeca();
  }

  // Previsão simples: linha reta (com rebote nas laterais) até onde o boneco pararia sozinho
  function previsao(p, dx, dy, tipo) {
    const f = e.fisica.FORCA_MAX * (tipo === 'super' ? e.fisica.SUPER : 1);
    let vx = dx * f, vy = dy * f, x = p.x, y = p.y;
    const pts = [[x, y]];
    const r = e.campo.R_PECA;
    for (let i = 0; i < 500 && Math.hypot(vx, vy) > 0.04; i++) {
      x += vx; y += vy;
      if (y < r) { y = r; vy = Math.abs(vy) * 0.8; }
      if (y > e.campo.A - r) { y = e.campo.A - r; vy = -Math.abs(vy) * 0.8; }
      if (x < r) { x = r; vx = Math.abs(vx) * 0.8; }
      if (x > e.campo.L - r) { x = e.campo.L - r; vx = -Math.abs(vx) * 0.8; }
      vx *= e.fisica.ATRITO; vy *= e.fisica.ATRITO;
      if (i % 4 === 0) pts.push([x, y]);
    }
    pts.push([x, y]);
    return pts;
  }

  // ---------- Desenho ----------
  function posicaoDoCampo(g) {
    if (giro === 1) g.setTransform(0, escala, -escala, 0, offX + e.campo.A * escala, offY);
    else if (giro === -1) g.setTransform(0, -escala, escala, 0, offX, offY + e.campo.L * escala);
    else g.setTransform(escala, 0, 0, escala, offX, offY);
  }
  // Grama, linhas, manchas e redes não mudam: são desenhadas uma vez e depois é só copiar
  function desenharCampoPronto(g) {
    const chave = [canvas.width, canvas.height, giro, escala].join();
    if (chave !== campoChave) {
      campoChave = chave;
      campoPronto ||= document.createElement('canvas');
      campoPronto.width = canvas.width; // (isto também limpa)
      campoPronto.height = canvas.height;
      const c = campoPronto.getContext('2d');
      posicaoDoCampo(c);
      desenharCampo(c);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(campoPronto, 0, 0);
    posicaoDoCampo(g);
  }
  // A jogada vem em 30 quadros por segundo: entre um e outro, desenha no meio do caminho e o movimento fica liso
  function entreQuadros(quadros, onde) {
    const i = Math.max(0, Math.min(quadros.length - 1, Math.floor(onde)));
    const a = quadros[i], b = quadros[i + 1], f = onde - i;
    return !a || !b || f <= 0 ? a : a.map((v, k) => v + (b[k] - v) * f);
  }
  function quadro(agora) {
    if (!raiz) return;
    if (agora - ultimoDesenho < pausaEntreQuadros() - 6) return proximoQuadro(ultimoDesenho);
    ultimoDesenho = agora;
    mudou = false;
    desenhar(agora);
    proximoQuadro(agora);
  }
  function desenhar(agora) {
    if (!e || !canvas.width) {
      if (e) redimensionar();
      return;
    }
    if (!aVista() && !anim) { if (e.fase === 'mirando') atualizarRelogio(); return; }
    const g = ctx2d;
    desenharCampoPronto(g);

    let bola = e.bola;
    let pos = new Map(e.pecas.map((p) => [p.id, p]));
    let setas = e.fase === 'mirando' ? e.jogadas : [];
    let muralhas = e.muralhas;
    let replay = false;
    if (anim) {
      const t = agora - anim.inicio;
      const n = anim.quadros.length;
      const fimNormal = n * MS_QUADRO;
      let i, onde = null;
      muralhas = anim.muralhas;
      if (t < 0) {
        i = 0;
        setas = anim.jogadas; // revela a mira de todo mundo antes da jogada
      } else if (t <= fimNormal) {
        onde = t / MS_QUADRO;
        i = Math.min(n - 1, Math.floor(onde));
        tocarSons(i);
      } else if (anim.gol && t > fimNormal + 1000) {
        // replay em câmera lenta do lance do gol
        const ini = Math.max(0, n - 90);
        const tr = t - fimNormal - 1000;
        onde = ini + tr / (MS_QUADRO * 2);
        i = Math.floor(onde);
        replay = true;
        if (i >= n) { anim = null; i = n - 1; }
      } else {
        i = n - 1;
        if (!anim.gol && t > fimNormal + 250) anim = null;
      }
      const q = anim ? entreQuadros(anim.quadros, onde ?? i) : null;
      if (q) {
        bola = { x: q[0], y: q[1] };
        pos = new Map(e.pecas.map((p, k) => [p.id, { ...p, x: q[2 + k * 2], y: q[3 + k * 2] }]));
        if (anim.gol && !replay && !golMostrado && i >= anim.golIdx && anim.golIdx >= 0) {
          golMostrado = agora;
          soltarConfete(anim.gol, bola);
          Som.tocar('torcida');
          setTimeout(() => Som.tocar('apito', true), 250);
        }
      }
    }

    // mira (setas + previsão)
    for (const s of setas) {
      const p = pos.get(s.peca);
      if (p && !(arrastando && arrastando.peca === s.peca)) desenharSeta(g, p, s.dx, s.dy, s.tipo, 0.85, false);
    }
    if (arrastando && arrastando.moveu) {
      const p = pos.get(arrastando.peca);
      const jog = e.jogadas.find((j) => j.peca === arrastando.peca);
      const tipo = jog ? jog.tipo : tipoLocal[arrastando.peca] || 'normal';
      if (p) desenharSeta(g, p, arrastando.dx, arrastando.dy, tipo, 1, true);
    }

    for (const p of pos.values()) desenharPeca(g, p, agora, muralhas.includes(p.id));
    desenharBola(g, bola);
    desenharConfetes(g);

    if (golMostrado && agora - golMostrado < 2400 && !replay) desenharGol(g, agora - golMostrado);
    if (replay) desenharReplay(g, agora);
    if (e.fase === 'mirando' && !anim) atualizarRelogio();
    posicionarAcoes();
  }

  function tocarSons(i) {
    if (!anim.sons.has('chutes')) {
      anim.sons.add('chutes');
      const maior = anim.jogadas.reduce((m, j) => Math.max(m, Math.hypot(j.dx, j.dy) * (j.tipo === 'super' ? 1.5 : 1)), 0);
      if (maior) Som.tocar('chute', Math.min(1.4, maior));
      if (anim.jogadas.some((j) => j.tipo === 'super')) Som.tocar('turbo');
    }
    for (const [qi, forca] of anim.impactos) {
      if (qi <= i && !anim.sons.has(qi)) {
        anim.sons.add(qi);
        Som.tocar('chute', forca);
      }
    }
  }

  function desenharCampo(g) {
    const { L, A, GOL_Y1, GOL_Y2, FUNDO_GOL } = e.campo;
    // borda ao redor (arquibancada de chiclete)
    g.fillStyle = '#2a1a2e';
    g.beginPath(); g.roundRect(-MARGEM_X + 10, -MARGEM_Y + 8, L + MARGEM_X * 2 - 20, A + MARGEM_Y * 2 - 16, 40); g.fill();
    // gramado listrado
    for (let i = 0; i < 10; i++) {
      g.fillStyle = i % 2 ? '#3f8f3a' : '#47a042';
      g.fillRect((L / 10) * i, 0, L / 10 + 1, A);
    }
    // manchas de chiclete e meleca (nojento, mas fofo)
    [[180, 120, 26, '#ff6fae'], [760, 470, 30, '#ff6fae'], [520, 70, 18, '#a6d14b'], [300, 510, 22, '#a6d14b'], [880, 110, 16, '#ff6fae']].forEach(([x, y, r, c]) => {
      g.globalAlpha = 0.22;
      g.fillStyle = c;
      g.beginPath(); g.ellipse(x, y, r * 1.4, r, 0.4, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(x + r * 1.3, y + r * 0.6, r * 0.35, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    });
    g.strokeStyle = 'rgba(255,255,255,0.8)';
    g.lineWidth = 4;
    g.strokeRect(0, 0, L, A);
    g.beginPath(); g.moveTo(L / 2, 0); g.lineTo(L / 2, A); g.stroke();
    g.beginPath(); g.arc(L / 2, A / 2, 80, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.beginPath(); g.arc(L / 2, A / 2, 5, 0, Math.PI * 2); g.fill();
    g.strokeRect(0, A / 2 - 150, 140, 300);
    g.strokeRect(L - 140, A / 2 - 150, 140, 300);
    g.beginPath(); g.arc(140, A / 2, 60, -Math.PI / 2.6, Math.PI / 2.6); g.stroke();
    g.beginPath(); g.arc(L - 140, A / 2, 60, Math.PI - Math.PI / 2.6, Math.PI + Math.PI / 2.6); g.stroke();
    // gols (o gol da esquerda é defendido pelo laranja)
    for (const [x, time] of [[-FUNDO_GOL, 'laranja'], [L, 'azul']]) {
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

  function desenharSeta(g, p, dx, dy, tipo, alfa, comPrevisao) {
    const ehSuper = tipo === 'super';
    const cor = ehSuper ? '#ffd23f' : (comPrevisao ? '#ffffff' : COR[p.time]);
    if (comPrevisao) {
      const pts = previsao(p, dx, dy, tipo);
      g.save();
      g.globalAlpha = 0.35;
      g.strokeStyle = '#fff';
      g.lineWidth = 3;
      g.setLineDash([4, 10]);
      g.beginPath();
      pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
      g.setLineDash([]);
      const [fx, fy] = pts[pts.length - 1];
      g.beginPath(); g.arc(fx, fy, e.campo.R_PECA, 0, Math.PI * 2); g.stroke();
      g.restore();
    }
    const fx = p.x + dx * SETA_MAX;
    const fy = p.y + dy * SETA_MAX;
    const ang = Math.atan2(dy, dx);
    g.save();
    g.globalAlpha = alfa;
    if (ehSuper) { g.shadowColor = '#ffd23f'; g.shadowBlur = 18; }
    g.strokeStyle = cor;
    g.fillStyle = cor;
    g.lineWidth = ehSuper ? 10 : 7;
    g.lineCap = 'round';
    g.setLineDash(ehSuper ? [] : [14, 10]);
    g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(fx, fy); g.stroke();
    g.setLineDash([]);
    const ponta = ehSuper ? 22 : 16;
    g.beginPath();
    g.moveTo(fx + Math.cos(ang) * ponta, fy + Math.sin(ang) * ponta);
    g.lineTo(fx + Math.cos(ang + 2.4) * ponta, fy + Math.sin(ang + 2.4) * ponta);
    g.lineTo(fx + Math.cos(ang - 2.4) * ponta, fy + Math.sin(ang - 2.4) * ponta);
    g.closePath(); g.fill();
    if (ehSuper) {
      g.shadowBlur = 0;
      dePe(g, fx, fy);
      g.font = '700 16px Fredoka, Nunito, sans-serif';
      g.textAlign = 'center';
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(0,0,0,.7)';
      g.strokeText('SUPER', fx, fy - 20);
      g.fillStyle = '#ffd23f';
      g.fillText('SUPER', fx, fy - 20);
    }
    g.restore();
  }

  function desenharPeca(g, p, agora, ehMuralha) {
    const r = e.campo.R_PECA;
    const meu = p.dono === eu && e.fase === 'mirando' && !anim;
    g.save();
    dePe(g, p.x, p.y);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath(); g.ellipse(p.x + 4, p.y + 7, r, r * 0.8, 0, 0, Math.PI * 2); g.fill();
    if (meu) {
      const sel = selecionada === p.id;
      g.strokeStyle = sel ? '#ff6fae' : 'rgba(255,255,255,' + (0.45 + 0.35 * Math.sin(agora / 200)) + ')';
      g.lineWidth = sel ? 5 : 4;
      g.beginPath(); g.arc(p.x, p.y, r + 9, 0, Math.PI * 2); g.stroke();
    }
    g.fillStyle = COR[p.time];
    g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = COR_ESCURA[p.time];
    g.lineWidth = 3;
    g.stroke();
    if (p.donoNome) {
      g.save();
      g.beginPath(); g.arc(p.x, p.y, r - 5, 0, Math.PI * 2); g.clip();
      g.drawImage(imagemAvatarJogo(p.donoNome).canvas, p.x - r + 5, p.y - r + 5, (r - 5) * 2, (r - 5) * 2);
      g.restore();
    } else {
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.beginPath(); g.arc(p.x, p.y, r - 5, 0, Math.PI * 2); g.fill();
    }
    if (ehMuralha) {
      // anel de tijolos em volta
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 + agora / 3000;
        g.save();
        g.translate(p.x + Math.cos(a) * (r + 8), p.y + Math.sin(a) * (r + 8));
        g.rotate(a + Math.PI / 2);
        g.fillStyle = k % 2 ? '#b9a48a' : '#9c8669';
        g.strokeStyle = '#4b3b2a';
        g.lineWidth = 2;
        g.beginPath(); g.roundRect(-8, -5, 16, 10, 3); g.fill(); g.stroke();
        g.restore();
      }
    }
    if (p.donoNome) {
      g.font = `700 ${Math.max(15, Math.round((10.5 * dpr) / escala))}px Nunito, sans-serif`; // em tela pequena o nome continua dando para ler
      g.textAlign = 'center';
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(0,0,0,0.7)';
      const yy = p.y + r + (ehMuralha ? 30 : 18) + Math.max(0, ((10.5 * dpr) / escala - 15) * 0.7);
      g.strokeText(p.donoNome, p.x, yy);
      g.fillStyle = '#fff';
      g.fillText(p.donoNome, p.x, yy);
    }
    g.restore();
  }

  function desenharBola(g, b) {
    const r = e.campo.R_BOLA;
    g.save();
    dePe(g, b.x, b.y);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath(); g.ellipse(b.x + 3, b.y + 5, r, r * 0.8, 0, 0, Math.PI * 2); g.fill();
    const grad = g.createRadialGradient(b.x - 5, b.y - 5, 2, b.x, b.y, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#d9d2c6');
    g.fillStyle = grad;
    g.beginPath(); g.arc(b.x, b.y, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2a1f2e';
    g.beginPath(); g.arc(b.x, b.y, 4.5, 0, Math.PI * 2); g.fill();
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      g.beginPath(); g.arc(b.x + Math.cos(a) * 10, b.y + Math.sin(a) * 10, 2.6, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }

  function soltarConfete(time, b) {
    for (let i = 0; i < 90; i++) {
      confetes.push({
        x: b.x, y: b.y, vx: (Math.random() - 0.5) * 22, vy: (Math.random() - 0.9) * 18,
        cor: Math.random() < 0.6 ? COR[time] : (Math.random() < 0.5 ? '#fff' : '#ff6fae'), vida: 90 + Math.random() * 40,
      });
    }
  }
  function desenharConfetes(g) {
    confetes = confetes.filter((c) => c.vida-- > 0);
    for (const c of confetes) {
      c.x += c.vx; c.y += c.vy; c.vx *= 0.98;
      if (giro) c.vx += 0.5 * giro; else c.vy += 0.5; // cai para o lado de baixo da tela
      g.fillStyle = c.cor;
      g.fillRect(c.x, c.y, 7, 7);
    }
  }

  function desenharGol(g, t) {
    const { L, A } = e.campo;
    const s = 1 + Math.sin(Math.min(t / 300, 1) * Math.PI) * 0.25;
    g.save();
    dePe(g, L / 2, A / 2);
    g.translate(L / 2, A / 2);
    g.scale(s * (giro ? 0.8 : 1), s * (giro ? 0.8 : 1));
    g.font = '700 128px Fredoka, Impact, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 12;
    g.strokeStyle = '#2a1a2e';
    g.strokeText('GOOOL!', 0, 0);
    g.fillStyle = anim && anim.gol ? COR[anim.gol] : '#ff6fae';
    g.fillText('GOOOL!', 0, 0);
    g.restore();
  }

  function desenharReplay(g, agora) {
    const { L, A } = e.campo;
    g.save();
    if (giro) { // escrito no alto da tela, por cima do campo girado
      g.setTransform(escala, 0, 0, escala, offX + (MARGEM_X - MARGEM_Y) * escala, offY - (MARGEM_X - MARGEM_Y) * escala);
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.fillRect(-MARGEM_X, -MARGEM_Y, A + MARGEM_Y * 2, 40);
    } else {
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.fillRect(-MARGEM_X, -MARGEM_Y, L + MARGEM_X * 2, 34);
      g.fillRect(-MARGEM_X, A + MARGEM_Y - 34, L + MARGEM_X * 2, 34);
    }
    g.font = '700 24px Fredoka, sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = Math.floor(agora / 500) % 2 ? '#ff5d6c' : '#fff';
    g.beginPath(); g.arc(-MARGEM_X + 30, -MARGEM_Y + 17, 7, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff';
    g.fillText('REPLAY', -MARGEM_X + 46, -MARGEM_Y + 18);
    g.restore();
  }

  function atualizarRelogio() {
    const el = barra.querySelector('.fut-relogio b');
    if (!el) return;
    const s = Math.max(0, Math.ceil((e.fimMira - agoraServidor()) / 1000));
    el.textContent = `${s}s`;
    el.parentElement.classList.toggle('urgente', s <= 5);
    if (s !== ultimoSegundo) {
      if (s <= 5 && s > 0 && e.meuTime) Som.tocar(s <= 2 ? 'tiqueForte' : 'tique');
      ultimoSegundo = s;
    }
  }

  return {
    titulo: 'Fut dos Bola', icone: 'bola', trilha: 'fut',
    montar, atualizar, evento, desmontar,
    avatares() { /* o campo é redesenhado a cada quadro com as fotos novas */ },
  };
})();
