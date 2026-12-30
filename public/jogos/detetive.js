'use strict';
// BOLA DETETIVE — tela do jogo

MODULOS_JOGO.palavras = (() => {
  let raiz = null;
  let e = null;            // estado vindo do servidor
  let rascunhoPista = '';  // mantém o que o chefe está digitando entre atualizações
  let rascunhoNumero = '1';
  let relogio = null;
  let ultimoSegundo = null;
  const NOME = { laranja: 'Laranja', azul: 'Azul', inocente: 'Inocente', coringa: 'Coringa', bomba: 'Bomba' };

  function montar(el) {
    raiz = criarEl('div', 'det');
    el.append(raiz);
    relogio = setInterval(atualizarRelogio, 250);
  }

  function atualizar(estado) {
    const foco = document.activeElement && document.activeElement.id;
    e = estado;
    desenhar();
    if (foco === 'det-pista' && $('#det-pista')) $('#det-pista').focus();
  }

  function evento(nome, d) {
    if (nome === 'palavras-revelou') {
      const carta = raiz && raiz.querySelector(`.det-carta[data-i="${d.i}"]`);
      if (carta) carta.classList.add('acabou-de-virar');
      Som.tocar('virarCarta');
      setTimeout(() => {
        if (d.cor === 'bomba') { Som.tocar('explosao'); raiz && raiz.classList.add('tremer'); }
        else if (d.cor === 'coringa') Som.tocar('coringa');
        else if (e && d.cor === e.vez) Som.tocar('acerto');
        else Som.tocar('erro');
      }, 120);
      setTimeout(() => raiz && raiz.classList.remove('tremer'), 700);
    } else if (nome === 'palavras-dica') {
      Som.tocar('dica');
    } else if (nome === 'palavras-fim') {
      setTimeout(() => Som.tocar(!e || !e.eu.time || e.eu.time === d.vencedor ? 'vitoria' : 'derrota'), 700);
    }
  }

  function atualizarRelogio() {
    const el = raiz && raiz.querySelector('.det-relogio');
    if (!el || !e || !e.prazo) return;
    const total = (e.pista ? e.tempos[e.modoTempo].chute : e.tempos[e.modoTempo].dica) * 1000;
    const falta = Math.max(0, e.prazo - agoraServidor());
    const s = Math.ceil(falta / 1000);
    el.querySelector('b').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    el.querySelector('i').style.width = Math.min(100, (falta / total) * 100) + '%';
    el.classList.toggle('urgente', s <= 10);
    if (s !== ultimoSegundo) {
      if (s <= 10 && s > 0) Som.tocar(s <= 3 ? 'tiqueForte' : 'tique');
      ultimoSegundo = s;
    }
  }

  // ---------- Desenho ----------
  function desenhar() {
    raiz.replaceChildren();
    if (e.fase === 'lobby') return desenharLobby();
    raiz.append(desenharPainelTimes(), desenharCentro());
    atualizarRelogio();
  }

  function botaoTime(time, chefe, texto, ic) {
    const b = criarEl('button', 'bt-time ' + time);
    b.type = 'button';
    b.append(icone(ic || (chefe ? 'detetive' : 'search')), document.createTextNode(' ' + texto));
    b.onclick = () => acaoJogo('time', { time, chefe });
    return b;
  }

  function linhaJogador(j) {
    const li = criarEl('li', j.id === eu ? 'sou-eu' : '');
    li.append(elAvatarJogo(j.nome, e.fase === 'lobby' ? 32 : 42), textoSpan(j.nome));
    if (j.chefe) li.append(icone('detetive', 'det-ic-chefe'));
    return li;
  }

  function desenharLobby() {
    const caixa = criarEl('div', 'det-lobby');
    caixa.append(criarEl('h3', 'titulo', 'Escolham os times'));
    caixa.append(criarEl('p', 'sub', 'Cada time precisa de 1 detetive-chefe (vê o segredo das cartas e dá as dicas) e pelo menos 1 investigador (adivinha as provas).'));
    if (e.placarNoite.laranja + e.placarNoite.azul) caixa.append(placarNoite());
    const colunas = criarEl('div', 'det-colunas');
    for (const time of ['laranja', 'azul']) {
      const col = criarEl('div', 'det-coluna ' + time);
      col.append(criarEl('h4', 'titulo', 'Time ' + NOME[time]));
      const chefe = e.jogadores.find((j) => j.time === time && j.chefe);
      const agentes = e.jogadores.filter((j) => j.time === time && !j.chefe);
      col.append(criarEl('div', 'det-rotulo', 'Detetive-chefe'));
      const ulC = criarEl('ul', 'det-lista');
      if (chefe) ulC.append(linhaJogador(chefe));
      else ulC.append(criarEl('li', 'vazio', 'ninguém ainda'));
      col.append(ulC);
      col.append(criarEl('div', 'det-rotulo', 'Investigadores'));
      const ulA = criarEl('ul', 'det-lista');
      agentes.forEach((j) => ulA.append(linhaJogador(j)));
      if (!agentes.length) ulA.append(criarEl('li', 'vazio', 'ninguém ainda'));
      col.append(ulA);
      const botoes = criarEl('div', 'det-botoes');
      if (!chefe) botoes.append(botaoTime(time, true, 'Ser detetive-chefe'));
      botoes.append(botaoTime(time, false, 'Ser investigador'));
      col.append(botoes);
      colunas.append(col);
    }
    caixa.append(colunas);
    const sem = e.jogadores.filter((j) => !j.time);
    if (sem.length) caixa.append(criarEl('p', 'sub', 'Sem time: ' + sem.map((j) => j.nome).join(', ')));
    const linhaTempo = criarEl('div', 'det-tempos');
    linhaTempo.append(criarEl('span', 'det-rotulo', 'Tempo de cada vez'));
    for (const [modo, t] of Object.entries(e.tempos)) {
      const b = criarEl('button', 'det-tempo' + (e.modoTempo === modo ? ' escolhido' : ''));
      b.type = 'button';
      b.append(criarEl('b', '', t.nome), criarEl('small', '', `dica ${t.dica}s · chutes ${t.chute}s`));
      b.onclick = () => acaoJogo('tempo', { modo });
      linhaTempo.append(b);
    }
    caixa.append(linhaTempo, desenharLegenda());
    const botoes = criarEl('div', 'det-acoes-lobby');
    const sortear = botaoIcone('shuffle', 'Sortear times', 'secundario');
    sortear.onclick = () => acaoJogo('embaralhar');
    const comecar = botaoIcone('circle-play', 'Começar partida', 'primario');
    comecar.onclick = () => acaoJogo('comecar');
    botoes.append(sortear, comecar);
    caixa.append(botoes);
    raiz.append(caixa);
  }

  function placarNoite() {
    const p = criarEl('div', 'det-placar-noite');
    p.append(icone('trophy'), textoSpan('Placar da noite'), textoSpan(String(e.placarNoite.laranja), 'n laranja'), textoSpan('x', 'x'), textoSpan(String(e.placarNoite.azul), 'n azul'));
    return p;
  }

  function desenharPainelTimes() {
    const painel = criarEl('aside', 'det-lado');
    if (e.placarNoite.laranja + e.placarNoite.azul) painel.append(placarNoite());
    for (const time of ['laranja', 'azul']) {
      const bloco = criarEl('div', 'det-time ' + time + (e.vez === time && e.fase === 'jogando' ? ' da-vez' : ''));
      const topo = criarEl('div', 'det-time-topo');
      topo.append(criarEl('b', 'titulo', 'Time ' + NOME[time]));
      const faltam = criarEl('span', 'det-faltam', e.restantes ? String(e.restantes[time]) : '');
      faltam.title = 'Provas que faltam achar';
      topo.append(faltam);
      bloco.append(topo);
      const ul = criarEl('ul', 'det-lista');
      e.jogadores.filter((j) => j.time === time).sort((a, b) => b.chefe - a.chefe).forEach((j) => ul.append(linhaJogador(j)));
      bloco.append(ul);
      if (!e.eu.time) bloco.append(botaoTime(time, false, 'Entrar', 'user-plus'));
      else if (e.eu.time === time && !e.eu.chefe && !e.jogadores.some((j) => j.time === time && j.chefe)) bloco.append(botaoTime(time, true, 'Virar detetive-chefe'));
      painel.append(bloco);
    }
    if (e.historico.length) {
      const h = criarEl('div', 'det-historico');
      h.append(criarEl('div', 'det-rotulo', 'Dicas'));
      e.historico.forEach((p) => h.append(criarEl('div', 'det-pista-antiga ' + p.time, `${p.palavra} · ${p.numero === 0 ? '∞' : p.numero}`)));
      painel.append(h);
    }
    painel.append(desenharLegenda());
    return painel;
  }

  function desenharCentro() {
    const centro = criarEl('div', 'det-centro');
    centro.append(desenharBarra());
    const grade = criarEl('div', 'det-grade');
    const souAgenteDaVez = e.fase === 'jogando' && e.pista && e.eu.time === e.vez && !e.eu.chefe;
    e.cartas.forEach((c, i) => {
      const carta = criarEl('button', 'det-carta' + (c.palavra.length > 8 ? ' longa' : ''));
      carta.type = 'button';
      carta.dataset.i = i;
      if (c.cor) carta.classList.add('cor-' + c.cor);
      if (c.revelada) carta.classList.add('revelada');
      if (e.eu.chefe && !c.revelada && e.fase === 'jogando') carta.classList.add('visao-chefe');
      if (e.fase === 'fim' && !c.revelada) carta.classList.add('visao-chefe', 'fim');
      if (c.euMarquei) carta.classList.add('marcada');
      carta.append(criarEl('span', 'det-palavra', c.palavra));
      if (c.revelada && c.quem) carta.append(criarEl('span', 'det-quem', c.quem));
      if (c.cor === 'bomba') carta.append(icone('bomb', 'det-icone'));
      if (c.cor === 'coringa') carta.append(icone('star', 'det-icone'));
      if (c.marcas.length) {
        const m = criarEl('span', 'det-marcas');
        c.marcas.forEach((n) => { const av = elAvatar(n, 20); av.title = n + ' marcou'; m.append(av); });
        carta.append(m);
      }
      if (souAgenteDaVez && !c.revelada) {
        carta.classList.add('clicavel');
        carta.title = c.euMarquei ? 'Clique de novo para REVELAR' : 'Clique para marcar (clique de novo para revelar)';
        carta.onclick = () => { Som.tocar('clique'); acaoJogo(c.euMarquei ? 'revelar' : 'marcar', { i }); };
      } else {
        carta.disabled = true;
      }
      grade.append(carta);
    });
    centro.append(grade);
    return centro;
  }

  function desenharBarra() {
    const barra = criarEl('div', 'det-barra');
    if (e.fase === 'fim') {
      barra.classList.add('fim', e.vencedor);
      const t = criarEl('b', 'titulo');
      t.append(icone('trophy'), document.createTextNode(` Time ${NOME[e.vencedor]} venceu!`));
      barra.append(t, criarEl('span', '', e.motivo));
      const novo = botaoIcone('rotate-ccw', 'Jogar de novo', 'primario');
      novo.onclick = () => acaoJogo('novo');
      barra.append(novo);
      return barra;
    }
    barra.classList.add(e.vez);
    barra.append(criarEl('span', 'det-vez titulo', `Vez do time ${NOME[e.vez]}`));
    const rel = criarEl('span', 'det-relogio');
    rel.title = e.pista ? 'Tempo para os investigadores chutarem' : 'Tempo para o detetive-chefe dar a dica';
    const barrinha = criarEl('span', 'det-relogio-barra');
    barrinha.append(document.createElement('i'));
    rel.append(icone('timer'), criarEl('b', '', ''), barrinha);
    barra.append(rel);
    const souChefeDaVez = e.eu.chefe && e.eu.time === e.vez;
    if (!e.pista) {
      if (souChefeDaVez) {
        const form = criarEl('form', 'det-form-pista');
        const inp = criarEl('input');
        inp.id = 'det-pista';
        inp.placeholder = soDedo ? 'Sua dica' : 'Sua dica (1 palavra)';
        inp.maxLength = 30;
        inp.autocomplete = 'off';
        inp.value = rascunhoPista;
        inp.oninput = () => (rascunhoPista = inp.value);
        const sel = criarEl('select');
        for (let n = 1; n <= 9; n++) sel.append(new Option(String(n), String(n)));
        sel.append(new Option('∞', '0'));
        sel.value = rascunhoNumero;
        sel.onchange = () => (rascunhoNumero = sel.value);
        const bt = botaoIcone('send', 'Dar dica', 'primario');
        bt.type = 'submit';
        form.append(inp, sel, bt);
        form.onsubmit = (ev) => {
          ev.preventDefault();
          acaoJogo('pista', { palavra: inp.value, numero: sel.value });
          rascunhoPista = '';
        };
        barra.append(form);
      } else {
        barra.append(criarEl('span', 'det-espera', 'Esperando o detetive-chefe dar a dica...'));
      }
    } else {
      const pista = criarEl('span', 'det-pista-atual');
      pista.append(icone('detetive'), criarEl('b', '', e.pista.palavra), criarEl('span', 'det-num', e.pista.numero === 0 ? '∞' : String(e.pista.numero)));
      barra.append(pista);
      if (e.pista.chutes < 99) barra.append(criarEl('span', 'det-chutes', `${e.pista.chutes} chute${e.pista.chutes > 1 ? 's' : ''} restante${e.pista.chutes > 1 ? 's' : ''}`));
      if (e.eu.time === e.vez && !e.eu.chefe) {
        barra.append(criarEl('span', 'det-dica', soDedo ? 'Toque para marcar; de novo para revelar' : 'Clique 1x para marcar, 2x para revelar'));
        const passar = botaoIcone('skip-forward', 'Passar a vez', 'secundario');
        passar.onclick = () => acaoJogo('passar');
        barra.append(passar);
      }
    }
    return barra;
  }

  function desenharLegenda() {
    const l = criarEl('div', 'det-legenda');
    [['laranja', 'Provas do Laranja'], ['azul', 'Provas do Azul'], ['inocente', 'Inocente: passa a vez'],
      ['coringa', 'Coringa: +1 chute'], ['bomba', 'Bomba: perde na hora']].forEach(([c, t]) => {
      const item = criarEl('span', 'det-leg');
      item.append(criarEl('i', 'det-leg-cor cor-' + c), textoSpan(t));
      l.append(item);
    });
    return l;
  }

  return {
    titulo: 'Bola Detetive', icone: 'detetive', trilha: 'detetive',
    montar, atualizar, evento,
    avatares() { if (e && raiz) desenhar(); },
    desmontar() { clearInterval(relogio); raiz = null; },
  };
})();
