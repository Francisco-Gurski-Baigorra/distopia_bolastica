'use strict';
// TRUCO GAÚCHO — mesa do jogo

MODULOS_JOGO.truco = (() => {
  const NOME_TRUCO = ['', 'Truco', 'Retruco', 'Vale quatro'];
  const NOME_ENVIDO = { envido: 'Envido', real: 'Real envido', falta: 'Falta envido' };
  const ICONE_TIME = { laranja: 'flame', azul: 'snowflake' };
  const ORDEM_CARTAS = [
    { n: 1, naipe: 'espadas' }, { n: 1, naipe: 'bastos' }, { n: 7, naipe: 'espadas' }, { n: 7, naipe: 'ouros' },
    { n: 3, naipe: 'copas' }, { n: 2, naipe: 'ouros' }, { n: 1, naipe: 'copas' }, { n: 12, naipe: 'bastos' },
    { n: 11, naipe: 'ouros' }, { n: 10, naipe: 'espadas' }, { n: 7, naipe: 'copas' }, { n: 6, naipe: 'bastos' },
    { n: 5, naipe: 'ouros' }, { n: 4, naipe: 'espadas' },
  ];

  let raiz, topo, mesa, rodape, lobby, painelLog, painelSinais;
  let e = null;
  let relogio = null;
  let ultimoSegundo = null;
  let confirmarMazo = 0;
  let jogando = false; // evita clique duplo numa carta
  let avisoMesa = null; // { texto, ate } aviso grande no meio da mesa (envido, fim da mão)
  let ultimaCarta = null; // só a carta que acabou de ser jogada faz a animação de cair na mesa

  function montar(el) {
    preCarregarCartas();
    raiz = criarEl('div', 'truco');
    topo = criarEl('div', 'truco-topo');
    const area = criarEl('div', 'truco-area');
    mesa = criarEl('div', 'truco-mesa');
    painelLog = criarEl('div', 'truco-log');
    area.append(mesa, painelLog);
    rodape = criarEl('div', 'truco-rodape');
    lobby = criarEl('div', 'truco-lobby');
    raiz.append(topo, area, rodape, lobby);
    el.append(raiz);
    relogio = setInterval(tique, 250);
  }

  function desmontar() {
    clearInterval(relogio);
    raiz = null;
  }

  function atualizar(estado) {
    e = estado;
    jogando = false;
    if (!e.acoes.includes('mazo')) confirmarMazo = 0;
    desenhar();
  }

  function evento(nome, d) {
    if (nome === 'truco-carta') {
      Som.tocar('cartaMesa');
      ultimaCarta = { chave: d.carta.n + '-' + d.carta.naipe, ate: performance.now() + 600 };
    }
    else if (nome === 'truco-fala') {
      const s = { truco: 'grito', retruco: 'grito', vale4: 'grito', quero: 'quero', naoquero: 'naoQuero', envido: 'dica', real: 'dica', falta: 'grito', flor: 'coringa', contraflor: 'coringa', mazo: 'erro' }[d.tipo];
      if (s) Som.tocar(s);
    } else if (nome === 'truco-vaza') {
      if (!e || !e.meuTime || !d.vencedor) Som.tocar('pop');
      else Som.tocar(d.vencedor === e.meuTime ? 'acerto' : 'erro');
    } else if (nome === 'truco-mao') {
      const nomeT = e ? e.nomesTimes[d.vencedor] : d.vencedor;
      avisoMesa = { texto: `${nomeT} leva ${d.pontos} ponto${d.pontos > 1 ? 's' : ''}`, sub: d.motivo, time: d.vencedor, ate: performance.now() + 3600 };
      setTimeout(() => Som.tocar('ponto'), 300);
    } else if (nome === 'truco-envido') {
      const nt = e ? e.nomesTimes : { laranja: 'Brasa', azul: 'Geada' };
      const l = d.melhor.laranja, a = d.melhor.azul;
      avisoMesa = {
        texto: `Envido: ${nt[d.vencedor]} +${d.pontos}`,
        sub: `${nt.laranja} ${l.pts} (${l.nome}) x ${a.pts} (${a.nome}) ${nt.azul}`, time: d.vencedor, ate: performance.now() + 3400,
      };
    } else if (nome === 'truco-embaralhar') {
      Som.tocar('embaralhar');
      raiz && raiz.classList.remove('distribuindo');
      void (raiz && raiz.offsetWidth);
      raiz && raiz.classList.add('distribuindo');
      setTimeout(() => raiz && raiz.classList.remove('distribuindo'), 900);
    } else if (nome === 'truco-fim') {
      setTimeout(() => Som.tocar(e && e.meuTime === d.vencedor ? 'vitoria' : (e && e.meuTime ? 'derrota' : 'vitoria')), 400);
    } else if (nome === 'truco-sinal') {
      Som.tocar('pop');
    }
    if (e) desenharMesa();
  }

  // relógio da vez + balões que somem
  function tique() {
    if (!e || !raiz) return;
    const anel = raiz.querySelector('.vez .truco-tempo');
    if (anel && e.prazo) {
      const falta = Math.max(0, e.prazo - agoraServidor());
      const total = (e.mao && e.mao.pedido ? Math.min(25, e.tempo) : e.tempo) * 1000;
      anel.style.setProperty('--p', Math.min(1, falta / total));
      const s = Math.ceil(falta / 1000);
      anel.dataset.s = s;
      const minhaVez = e.acoes.length > 0;
      if (minhaVez && s !== ultimoSegundo && s <= 5 && s > 0) Som.tocar(s <= 2 ? 'tiqueForte' : 'tique');
      ultimoSegundo = s;
    }
    if (avisoMesa && performance.now() > avisoMesa.ate) { avisoMesa = null; desenharMesa(); }
    const agora = agoraServidor();
    let mudou = false;
    for (const b of raiz.querySelectorAll('.truco-balao')) {
      if (Number(b.dataset.ate) < agora) { b.remove(); mudou = true; }
    }
    if (mudou) e.falas = e.falas.filter((f) => f.ate > agora);
  }

  // ---------- Desenho ----------
  function desenhar() {
    if (!raiz) return;
    raiz.classList.toggle('no-lobby', e.fase !== 'jogando');
    mesa.dataset.n = e.assentos.length;
    desenharTopo();
    desenharMesa();
    desenharRodape();
    desenharLobby();
    desenharLog();
  }

  function tentos(pontos, alvo) {
    // palitinhos de fósforo, como se marca o truco na mesa: cada quadradinho fechado = 5
    const svg = document.createElementNS(SVG_NS, 'svg');
    const grupos = Math.ceil(alvo / 5);
    svg.setAttribute('viewBox', `0 0 ${grupos * 18 + 2} 18`);
    svg.setAttribute('class', 'truco-tentos');
    for (let g = 0; g < grupos; g++) {
      const x = 2 + g * 18, y = 2, t = 13;
      const linhas = [[x, y, x + t, y], [x + t, y, x + t, y + t], [x + t, y + t, x, y + t], [x, y + t, x, y], [x, y, x + t, y + t]];
      linhas.forEach(([x1, y1, x2, y2], k) => {
        const n = g * 5 + k;
        if (n >= alvo) return;
        const l = document.createElementNS(SVG_NS, 'line');
        l.setAttribute('x1', x1); l.setAttribute('y1', y1); l.setAttribute('x2', x2); l.setAttribute('y2', y2);
        l.setAttribute('class', n < pontos ? 'feito' : 'vazio');
        svg.append(l);
      });
    }
    return svg;
  }

  function desenharTopo() {
    topo.replaceChildren();
    const nt = e.nomesTimes;
    const placar = criarEl('div', 'truco-placar');
    for (const t of ['laranja', 'azul']) {
      const lado = criarEl('div', 'truco-lado ' + t + (e.meuTime === t ? ' meu' : ''));
      const nome = criarEl('span', 'truco-time-nome titulo');
      nome.append(icone(ICONE_TIME[t]), document.createTextNode(' ' + nt[t]));
      const pts = criarEl('b', 'truco-pontos', String(e.placar[t]));
      const fase = criarEl('small', 'truco-boas', e.opcoes.pontos === 24 ? (e.placar[t] >= 12 ? 'nas boas' : 'nas ruins') : '');
      lado.append(nome, pts, tentos(e.placar[t], e.opcoes.pontos), fase);
      placar.append(lado);
      if (t === 'laranja') placar.append(criarEl('span', 'truco-x', 'x'));
    }
    topo.append(placar);
    const info = criarEl('div', 'truco-info');
    if (e.fase === 'jogando' && e.mao) {
      const valor = criarEl('span', 'truco-valor');
      valor.append(icone('coins'), document.createTextNode(` Valendo ${e.mao.truco.valor}`));
      if (e.mao.truco.nivel) valor.append(criarEl('small', '', ' · ' + NOME_TRUCO[e.mao.truco.nivel]));
      info.append(valor, criarEl('span', 'truco-modo', `${e.modo} · mão ${e.numMao} · até ${e.opcoes.pontos}${e.opcoes.flor ? ' · com flor' : ''}`));
    }
    topo.append(info);
  }

  function posicoes(n) {
    // começa em mim (embaixo) e segue a ordem das jogadas (para a direita, sentido anti-horário)
    const lista = [];
    for (let k = 0; k < n; k++) {
      const ang = Math.PI / 2 - (k * 2 * Math.PI) / n;
      const [rx, ry] = window.Cel?.ativo ? [37, 36] : [41, 37];
      lista.push({ x: 50 + Math.cos(ang) * rx, y: 50 + Math.sin(ang) * ry, ang });
    }
    return lista;
  }

  function desenharMesa() {
    if (!mesa) return;
    mesa.replaceChildren();
    const pano = criarEl('div', 'truco-pano');
    pano.append(icone('cuia', 'truco-marca'), criarEl('span', 'truco-marca-texto', 'Truco Gaúcho'));
    mesa.append(pano);
    if (!e.assentos.length) return;
    const n = e.assentos.length;
    const k0 = Math.max(0, e.assentos.findIndex((s) => s.id === eu));
    const pos = posicoes(n);
    const m = e.mao;
    const visual = (s) => pos[(e.assentos.indexOf(s) - k0 + n) % n];
    // cartas na mesa: a vaza atual ou a última que terminou
    let naMesa = m ? m.jogadas : [];
    let vazaFeita = null;
    if (m && !naMesa.length && m.ultimaVaza) { naMesa = m.ultimaVaza.cartas; vazaFeita = m.ultimaVaza; }
    for (const s of e.assentos) {
      const p = visual(s);
      const jogadaDele = naMesa.find((x) => x.id === s.id);
      if (jogadaDele) desenharJogada(s, p, jogadaDele, vazaFeita);
      if (s.id === eu && e.sentado) continue; // eu apareço embaixo, junto das minhas cartas
      const lado = p.y < 30 ? 'em-cima ' : p.x > 60 ? 'lado-dir ' : p.x < 40 ? 'lado-esq ' : '';
      const el = criarEl('div', 'truco-assento ' + lado + s.time + (m && m.vez === s.id && e.fase === 'jogando' ? ' vez' : '') + (s.id === eu ? ' sou-eu' : '') + (s.ausente ? ' ausente' : ''));
      el.style.left = p.x + '%';
      el.style.top = p.y + '%';
      const foto = criarEl('div', 'truco-foto');
      foto.append(elAvatarJogo(s.nome, 78));
      const anel = criarEl('div', 'truco-tempo');
      foto.append(anel);
      el.append(foto);
      const nome = criarEl('div', 'truco-nome');
      nome.append(icone(ICONE_TIME[s.time]), textoSpan(s.nome));
      el.append(nome);
      if (s.mao) el.append(criarEl('span', 'truco-selo', 'mão'));
      if (s.pe) el.append(seloPe());
      if (s.ausente) el.append(criarEl('span', 'truco-selo ausente', 'caiu'));
      // cartas na mão (de costas) ou o que sobrou no fim da mão (de frente)
      if (s.id !== eu) {
        const leque = criarEl('div', 'truco-leque');
        const sobras = m && m.sobras && m.sobras.find((x) => x.id === s.id);
        if (sobras) sobras.cartas.forEach((c) => leque.append(cartaEspanhola(c, { pequena: true })));
        else for (let i = 0; i < s.cartas; i++) leque.append(versoCarta(true));
        el.append(leque);
      }
      const b = balao(s.id);
      if (b) el.append(b);
      mesa.append(el);
    }
    // vazas da mão
    if (m) {
      const vz = criarEl('div', 'truco-vazas');
      for (let i = 0; i < 3; i++) {
        const v = m.vazas[i];
        const bola = criarEl('span', 'truco-vaza' + (v ? (v.vencedor ? ' ' + v.vencedor : ' parda') : ''));
        bola.title = v ? (v.vencedor ? `Vaza ${i + 1}: ${e.nomesTimes[v.vencedor]}` : `Vaza ${i + 1}: empatou`) : `Vaza ${i + 1}`;
        vz.append(bola);
      }
      mesa.append(vz);
    }
    // pedido em aberto
    if (m && m.pedido && e.fase === 'jogando') {
      const p = m.pedido;
      const b = criarEl('div', 'truco-pedido ' + p.time);
      const nomePedido = p.tipo === 'truco' ? NOME_TRUCO[p.nivel] : p.chamadas.map((c) => NOME_ENVIDO[c]).join(' + ');
      b.append(criarEl('b', 'titulo', nomePedido.toUpperCase() + '!'));
      const paraMim = e.acoes.includes('quero');
      let texto = `Esperando ${e.nomesTimes[p.alvo]} responder...`;
      if (paraMim) texto = p.tipo === 'envido' && e.peDoMeuTime ? `${p.porNome} pediu. Você é o pé: você responde.` : `${p.porNome} pediu. O seu time responde.`;
      else if (p.tipo === 'envido' && p.alvo === e.meuTime && e.peDoMeuTime) texto = `${p.porNome} pediu. Quem responde é o pé do seu time: ${e.peDoMeuTime.nome}.`;
      else if (p.tipo === 'envido' && e.assentos.length > 2) texto = `Esperando o pé do time ${e.nomesTimes[p.alvo]} responder...`;
      b.append(criarEl('span', '', texto));
      mesa.append(b);
    }
    // aviso grande (envido, fim da mão, fim da partida)
    const fimPartida = e.fase === 'fim' && e.vencedor;
    if (avisoMesa && !fimPartida) {
      const a = criarEl('div', 'truco-aviso ' + avisoMesa.time);
      a.append(criarEl('b', 'titulo', avisoMesa.texto), criarEl('small', '', avisoMesa.sub || ''));
      mesa.append(a);
    }
  }

  // selo "pé": em dupla e trio, é quem pede e responde o envido pelo time
  function seloPe() {
    const selo = criarEl('span', 'truco-selo pe', 'pé');
    selo.title = 'Pé do time: o último do time a jogar. É quem pede e responde o envido.';
    return selo;
  }

  function balao(id) {
    const fala = [...e.falas].reverse().find((f) => f.id === id);
    if (!fala) return null;
    const b = criarEl('div', 'truco-balao' + (fala.sinal ? ' sinal' : '') + ' fala-' + fala.tipo);
    b.dataset.ate = fala.ate;
    if (fala.sinal) b.append(icone('eye'), textoSpan(fala.texto));
    else b.textContent = fala.texto;
    return b;
  }

  function desenharJogada(s, p, jogada, vazaFeita) {
    const m = e.mao;
    const c = cartaEspanhola(jogada.carta);
    c.classList.add('na-mesa');
    if (vazaFeita) c.classList.add(vazaFeita.quem === s.id ? 'ganhou' : 'perdeu');
    if (ultimaCarta && performance.now() < ultimaCarta.ate && ultimaCarta.chave === jogada.carta.n + '-' + jogada.carta.naipe) c.classList.add('ultima');
    const cx = 50 + Math.cos(p.ang) * 15, cy = 50 + Math.sin(p.ang) * 15;
    c.style.left = cx + '%';
    c.style.top = cy + '%';
    c.style.setProperty('--giro', ((e.assentos.indexOf(s) * 37) % 14 - 7) + 'deg');
    mesa.append(c);
  }

  function botao(acao, texto, classe, ic) {
    const b = ic ? botaoIcone(ic, texto, 'truco-bt ' + (classe || '')) : criarEl('button', 'truco-bt ' + (classe || ''), texto);
    b.type = 'button';
    b.onclick = () => {
      if (acao === 'mazo') {
        if (Date.now() - confirmarMazo > 2500) {
          confirmarMazo = Date.now();
          b.textContent = soDedo ? 'Toque de novo para ir ao mazo' : 'Clique de novo para ir ao mazo';
          return;
        }
      }
      Som.tocar('clique');
      acaoJogo(acao);
    };
    return b;
  }

  function desenharRodape() {
    rodape.replaceChildren();
    if (e.fase !== 'jogando') return;
    const m = e.mao;
    if (!e.sentado) {
      const s = criarEl('div', 'truco-assistindo');
      s.append(icone('eye'), document.createTextNode(' Você está assistindo esta partida'));
      rodape.append(s);
      return;
    }
    // eu (foto, tempo e balão)
    const meuAssento = e.assentos.find((x) => x.id === eu);
    if (meuAssento) {
      const euEl = criarEl('div', 'truco-eu ' + meuAssento.time + (m && m.vez === eu ? ' vez' : ''));
      const foto = criarEl('div', 'truco-foto');
      foto.append(elAvatarJogo(meuAssento.nome, 78), criarEl('div', 'truco-tempo'));
      euEl.append(foto);
      if (meuAssento.mao) euEl.append(criarEl('span', 'truco-selo', 'mão'));
      if (meuAssento.pe) euEl.append(seloPe());
      const b = balao(eu);
      if (b) euEl.append(b);
      rodape.append(euEl);
    }
    // minhas cartas
    const mao = criarEl('div', 'truco-minha-mao');
    const possoJogar = e.acoes.includes('jogar');
    e.minhasCartas.forEach((c, i) => {
      const el = cartaEspanhola(c);
      el.classList.add('minha');
      el.style.setProperty('--i', i);
      el.style.setProperty('--n', e.minhasCartas.length);
      if (possoJogar) {
        el.classList.add('jogavel');
        el.title = 'Jogar ' + c.nome;
        el.onclick = () => {
          if (jogando) return;
          jogando = true;
          el.classList.add('saindo');
          acaoJogo('jogar', { i });
        };
      }
      mao.append(el);
    });
    rodape.append(mao);
    // informações e botões
    const lado = criarEl('div', 'truco-controles');
    const info = criarEl('div', 'truco-meu-info');
    if (m && !m.vazas.length && !m.envido.feito) {
      if (e.minhaFlor) info.append(criarEl('span', 'truco-flor', `Você tem FLOR (${e.minhaFlor})`));
      else if (e.meuEnvido !== null) info.append(criarEl('span', 'truco-envido-info', `Seu envido: ${e.meuEnvido}`));
      // em dupla e trio, o envido é com o pé do time
      if (e.peDoMeuTime && !e.minhaFlor && !m.pedido) {
        info.append(criarEl('span', 'truco-dica-pe', e.peDoMeuTime.id === eu ? 'Você é o pé: o envido é com você' : `O envido é com o pé: ${e.peDoMeuTime.nome}`));
      }
    }
    if (m && m.vez === eu && !m.pedido) info.append(criarEl('span', 'truco-sua-vez', 'Sua vez!'));
    lado.append(info);
    const botoes = criarEl('div', 'truco-botoes');
    const a = e.acoes;
    if (a.includes('quero')) {
      botoes.append(botao('quero', 'Quero', 'quero', 'check'), botao('naoquero', 'Não quero', 'naoquero', 'x'));
    }
    for (const t of ['truco', 'retruco', 'vale4']) {
      if (a.includes(t)) botoes.append(botao(t, ({ truco: 'TRUCO!', retruco: 'RETRUCO!', vale4: 'VALE QUATRO!' })[t], 'grito'));
    }
    if (a.includes('flor')) botoes.append(botao('flor', 'FLOR!', 'flor', 'sparkles'));
    if (a.includes('envido')) botoes.append(botao('envido', 'Envido', 'envido'));
    if (a.includes('real')) botoes.append(botao('real', 'Real envido', 'envido'));
    if (a.includes('falta')) botoes.append(botao('falta', `Falta envido${m && m.pedido ? ` (${m.pedido.valorFalta})` : ''}`, 'envido'));
    if (a.includes('mazo')) botoes.append(botao('mazo', 'Ir ao mazo', 'mazo', 'undo-2'));
    lado.append(botoes);
    // sinais para o parceiro (só em dupla ou trio)
    if (e.assentos.length > 2) {
      const bt = botaoIcone('eye', 'Sinais', 'truco-bt sinais', 'Mande um sinal secreto: só o seu time vê');
      bt.onclick = () => { painelSinais.hidden = !painelSinais.hidden; };
      painelSinais = criarEl('div', 'truco-sinais');
      painelSinais.hidden = true;
      painelSinais.append(criarEl('small', '', 'Só o seu time vê'));
      for (const [k, t] of Object.entries(e.escolhas.sinais)) {
        const s = criarEl('button', 'truco-sinal', t);
        s.type = 'button';
        s.onclick = () => { acaoJogo('sinal', { s: k }); painelSinais.hidden = true; };
        painelSinais.append(s);
      }
      const caixa = criarEl('div', 'truco-sinais-caixa');
      caixa.append(bt, painelSinais);
      lado.append(caixa);
    }
    rodape.append(lado);
  }

  function desenharLog() {
    painelLog.replaceChildren();
    if (e.fase !== 'jogando') { painelLog.hidden = true; return; }
    painelLog.hidden = false;
    painelLog.append(criarEl('div', 'det-rotulo', 'Acontecendo'));
    [...e.log].reverse().forEach((t) => painelLog.append(criarEl('div', 'truco-log-item', t)));
  }

  function desenharLobby() {
    lobby.hidden = e.fase === 'jogando';
    if (lobby.hidden) return;
    lobby.replaceChildren();
    const caixa = criarEl('div', 'truco-caixa');
    const nt = e.nomesTimes;
    if (e.fase === 'fim' && e.vencedor) {
      const r = criarEl('div', 'truco-resultado ' + e.vencedor);
      r.append(icone('trophy'), criarEl('b', 'titulo', `Time ${nt[e.vencedor]} venceu!`), criarEl('span', 'titulo', `${e.placar.laranja} x ${e.placar.azul}`));
      caixa.append(r);
    } else {
      const h = criarEl('h3', 'titulo');
      h.append(icone('cuia'), document.createTextNode(' Truco Gaúcho'));
      caixa.append(h, criarEl('p', 'sub', 'Baralho espanhol, regras do truco gaúcho. 2 pessoas = 1x1, 4 pessoas = 2x2, 6 pessoas = 3x3.'));
    }
    const cols = criarEl('div', 'truco-cols');
    for (const t of ['laranja', 'azul']) {
      const col = criarEl('div', 'truco-col ' + t);
      const h4 = criarEl('h4', 'titulo');
      h4.append(icone(ICONE_TIME[t]), document.createTextNode(' Time ' + nt[t]));
      col.append(h4);
      const ul = criarEl('ul', 'det-lista');
      const membros = e.jogadores.filter((j) => j.time === t);
      membros.forEach((j) => {
        const li = criarEl('li', j.id === eu ? 'sou-eu' : '');
        li.append(elAvatarJogo(j.nome, 32), textoSpan(j.nome));
        ul.append(li);
      });
      if (!membros.length) ul.append(criarEl('li', 'vazio', 'ninguém ainda'));
      col.append(ul);
      const aqui = e.meuTime === t;
      const bt = criarEl('button', 'bt-time ' + t);
      bt.type = 'button';
      bt.append(icone(aqui ? 'check' : 'user-plus'), document.createTextNode(aqui ? ' Você está aqui' : ' Entrar'));
      bt.onclick = () => acaoJogo('time', { time: t });
      col.append(bt);
      cols.append(col);
    }
    caixa.append(cols);
    const l = e.jogadores.filter((j) => j.time === 'laranja').length;
    const a = e.jogadores.filter((j) => j.time === 'azul').length;
    const modo = criarEl('div', 'truco-modo-lobby');
    if (l && l === a && l <= 3) modo.append(icone('circle-check'), document.createTextNode(` Modo ${l}x${a}: pronto para começar`));
    else if (!l || !a) modo.append(icone('info'), document.createTextNode(' Cada time precisa de gente (1, 2 ou 3 de cada lado)'));
    else modo.append(icone('triangle-alert'), document.createTextNode(` Os times precisam ter o mesmo tamanho (agora ${l}x${a})`));
    caixa.append(modo);
    // opções
    const op = criarEl('div', 'truco-opcoes');
    const grupo = (rotulo, valores, atual, fmt, enviar) => {
      const g = criarEl('div', 'fut-grupo');
      g.append(criarEl('span', 'det-rotulo', rotulo));
      valores.forEach((v) => {
        const b = criarEl('button', 'chip' + (v === atual ? ' ativa' : ''), fmt(v));
        b.type = 'button';
        b.onclick = () => acaoJogo('opcoes', enviar(v));
        g.append(b);
      });
      return g;
    };
    op.append(grupo('Partida de', e.escolhas.pontos, e.opcoes.pontos, (v) => `${v} pontos`, (v) => ({ pontos: v })));
    op.append(grupo('Flor', [true, false], e.opcoes.flor, (v) => (v ? 'Com flor' : 'Sem flor'), (v) => ({ flor: v })));
    op.append(grupo('Tempo por jogada', e.escolhas.tempos, e.opcoes.tempo, (v) => `${v}s`, (v) => ({ tempo: v })));
    caixa.append(op);
    const botoes = criarEl('div', 'det-acoes-lobby');
    const sortear = botaoIcone('shuffle', 'Sortear times', 'secundario');
    sortear.onclick = () => acaoJogo('embaralhar');
    const comecar = botaoIcone(e.fase === 'fim' ? 'rotate-ccw' : 'circle-play', e.fase === 'fim' ? 'Jogar de novo' : 'Começar partida', 'primario');
    comecar.onclick = () => acaoJogo('comecar');
    botoes.append(sortear, comecar);
    caixa.append(botoes);
    // regras resumidas
    const regras = criarEl('details', 'truco-regras');
    regras.append(criarEl('summary', '', 'Como funciona (ordem das cartas e pontos)'));
    const ordem = criarEl('div', 'truco-ordem');
    ORDEM_CARTAS.forEach((c, i) => {
      const item = criarEl('div', 'truco-ordem-item');
      item.append(cartaEspanhola(c, { pequena: true }), criarEl('small', '', i === 4 ? 'todos os 3' : i === 5 ? 'todos os 2' : i === 6 ? 'ás de copa e ouro' : i === 7 ? 'reis' : i === 8 ? 'cavalos' : i === 9 ? 'sotas' : i === 10 ? '7 de copa e basto' : i >= 11 ? `todos os ${c.n}` : apelidoCarta(c)));
      ordem.append(item);
    });
    regras.append(criarEl('p', 'sub', 'Da mais forte (esquerda) para a mais fraca (direita):'), ordem);
    const lista = criarEl('ul', 'truco-regras-lista');
    [
      'Cada mão tem até 3 vazas. Quem ganhar 2 leva. Se empatar (parda), vale a regra do truco: quem fez a primeira leva, ou quem é mão.',
      'Truco vale 2, Retruco 3, Vale quatro 4. Quem corre (não quero) dá o valor anterior para o outro time.',
      'Envido (só na primeira vaza, antes de jogar a sua primeira carta): duas cartas do mesmo naipe = 20 + a soma delas (figuras valem 0). Envido 2, Real envido 3, Falta envido = o que falta para quem está na frente fechar a partida.',
      'Em dupla e trio, quem pede e responde o envido é o pé de cada time (o último do time a jogar, com o selo PÉ). Os parceiros avisam os pontos pelos Sinais.',
      'Flor: três cartas do mesmo naipe valem 3 pontos (flor contra flor vale 6). Quem tem flor canta a flor (não pede envido), e a flor anula o envido.',
      'Ir ao mazo: desiste da mão e o outro time leva o que estava valendo.',
      'Nas duplas e trios, use os Sinais para avisar o parceiro em segredo.',
    ].forEach((t) => lista.append(criarEl('li', '', t)));
    regras.append(lista);
    caixa.append(regras);
    lobby.append(caixa);
  }

  return {
    titulo: 'Truco Gaúcho', icone: 'cuia', trilha: 'truco',
    montar, atualizar, evento, desmontar,
    avatares() { if (e && raiz) desenhar(); },
  };
})();
