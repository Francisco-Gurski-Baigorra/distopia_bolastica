'use strict';
// BOLA DETETIVE — tela do jogo

MODULOS_JOGO.palavras = (() => {
  let raiz = null;
  let e = null;           // estado vindo do servidor
  let rascunhoPista = ''; // mantém o que o chefe está digitando entre atualizações
  let rascunhoNumero = '1';
  let relogio = null;
  const NOME = { verde: 'Verde', roxo: 'Roxo', inocente: 'Inocente', coringa: 'Coringa', bomba: 'Bomba' };

  function montar(el) {
    raiz = criarEl('div', 'det');
    el.append(raiz);
    relogio = setInterval(atualizarRelogio, 250);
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
  }

  function atualizar(estado) {
    const foco = document.activeElement && document.activeElement.id;
    e = estado;
    desenhar();
    if (foco === 'det-pista' && $('#det-pista')) $('#det-pista').focus();
  }

  function evento(nome, d) {
    if (nome !== 'palavras-revelou') return;
    const carta = raiz && raiz.querySelector(`.det-carta[data-i="${d.i}"]`);
    if (carta) carta.classList.add('acabou-de-virar');
    if (d.cor === 'bomba') raiz.classList.add('tremer');
    setTimeout(() => raiz && raiz.classList.remove('tremer'), 700);
  }

  // ---------- Desenho ----------
  function desenhar() {
    raiz.replaceChildren();
    if (e.fase === 'lobby') return desenharLobby();
    raiz.append(desenharPainelTimes(), desenharCentro());
    atualizarRelogio();
  }

  function botaoTime(time, chefe, texto) {
    const b = criarEl('button', 'det-bt ' + time, texto);
    b.type = 'button';
    b.onclick = () => acaoJogo('time', { time, chefe });
    return b;
  }

  function linhaJogador(j) {
    const li = criarEl('li', j.id === eu ? 'sou-eu' : '');
    const av = elAvatar(j.nome, 20);
    li.append(av, textoSpan(j.nome + (j.chefe ? ' 🕵️' : '')));
    return li;
  }

  function desenharLobby() {
    const caixa = criarEl('div', 'det-lobby');
    caixa.append(criarEl('h3', 'titulo-gosma', 'Escolham os times'));
    caixa.append(criarEl('p', 'sub', 'Cada time precisa de 1 detetive-chefe (vê o segredo das cartas e dá as dicas) e pelo menos 1 investigador (adivinha as provas).'));
    const colunas = criarEl('div', 'det-colunas');
    for (const time of ['verde', 'roxo']) {
      const col = criarEl('div', 'det-coluna ' + time);
      col.append(criarEl('h4', '', 'Time ' + NOME[time]));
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
      if (!chefe) botoes.append(botaoTime(time, true, '🕵️ Ser detetive-chefe'));
      botoes.append(botaoTime(time, false, '🔎 Ser investigador'));
      col.append(botoes);
      colunas.append(col);
    }
    caixa.append(colunas);
    const sem = e.jogadores.filter((j) => !j.time);
    if (sem.length) caixa.append(criarEl('p', 'sub', 'Sem time: ' + sem.map((j) => j.nome).join(', ')));
    // tempo
    const linhaTempo = criarEl('div', 'det-tempos');
    linhaTempo.append(criarEl('span', 'det-rotulo', 'Tempo de cada vez'));
    for (const [modo, t] of Object.entries(e.tempos)) {
      const b = criarEl('button', 'det-tempo' + (e.modoTempo === modo ? ' escolhido' : ''));
      b.type = 'button';
      b.append(criarEl('b', '', t.nome), criarEl('small', '', `dica ${t.dica}s · chutes ${t.chute}s`));
      b.onclick = () => acaoJogo('tempo', { modo });
      linhaTempo.append(b);
    }
    caixa.append(linhaTempo);
    caixa.append(desenharLegenda());
    const comecar = criarEl('button', 'primario', '▶ Começar partida');
    comecar.type = 'button';
    comecar.onclick = () => acaoJogo('comecar');
    caixa.append(comecar);
    raiz.append(caixa);
  }

  function desenharPainelTimes() {
    const painel = criarEl('aside', 'det-lado');
    for (const time of ['verde', 'roxo']) {
      const bloco = criarEl('div', 'det-time ' + time + (e.vez === time && e.fase === 'jogando' ? ' da-vez' : ''));
      const topo = criarEl('div', 'det-time-topo');
      topo.append(criarEl('b', '', 'Time ' + NOME[time]), criarEl('span', 'det-faltam', e.restantes ? String(e.restantes[time]) : ''));
      bloco.append(topo);
      const ul = criarEl('ul', 'det-lista');
      e.jogadores.filter((j) => j.time === time).sort((a, b) => b.chefe - a.chefe).forEach((j) => ul.append(linhaJogador(j)));
      bloco.append(ul);
      if (!e.eu.time || (e.eu.time === time && !e.eu.chefe)) {
        if (!e.eu.time) bloco.append(botaoTime(time, false, 'Entrar'));
        else if (!e.jogadores.some((j) => j.time === time && j.chefe)) bloco.append(botaoTime(time, true, 'Virar detetive-chefe'));
      }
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
      const carta = criarEl('button', 'det-carta');
      carta.type = 'button';
      carta.dataset.i = i;
      if (c.cor) carta.classList.add('cor-' + c.cor);
      if (c.revelada) carta.classList.add('revelada');
      if (e.eu.chefe && !c.revelada && e.fase === 'jogando') carta.classList.add('visao-chefe');
      if (c.euMarquei) carta.classList.add('marcada');
      carta.append(criarEl('span', 'det-palavra', c.palavra));
      if (c.revelada && c.quem) carta.append(criarEl('span', 'det-quem', c.quem));
      if (c.cor === 'bomba') carta.append(criarEl('span', 'det-icone', '💣'));
      if (c.cor === 'coringa') carta.append(criarEl('span', 'det-icone', '⭐'));
      if (c.marcas.length) {
        const m = criarEl('span', 'det-marcas');
        c.marcas.forEach((n) => m.append(criarEl('span', 'det-marca', n)));
        carta.append(m);
      }
      if (souAgenteDaVez && !c.revelada) {
        carta.classList.add('clicavel');
        carta.title = c.euMarquei ? 'Clique de novo para REVELAR' : 'Clique para marcar (clique de novo para revelar)';
        carta.onclick = () => acaoJogo(c.euMarquei ? 'revelar' : 'marcar', { i });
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
      barra.append(criarEl('b', '', `🏆 Time ${NOME[e.vencedor]} venceu!`), criarEl('span', '', e.motivo));
      const novo = criarEl('button', 'primario', 'Jogar de novo');
      novo.type = 'button';
      novo.onclick = () => acaoJogo('novo');
      barra.append(novo);
      return barra;
    }
    barra.classList.add(e.vez);
    const vez = criarEl('span', 'det-vez', `Vez do time ${NOME[e.vez]}`);
    barra.append(vez);
    const rel = criarEl('span', 'det-relogio');
    rel.title = e.pista ? 'Tempo para os investigadores chutarem' : 'Tempo para o detetive-chefe dar a dica';
    rel.append(criarEl('b', '', ''), criarEl('span', 'det-relogio-barra'));
    rel.querySelector('.det-relogio-barra').append(document.createElement('i'));
    barra.append(rel);
    const souChefeDaVez = e.eu.chefe && e.eu.time === e.vez;
    if (!e.pista) {
      if (souChefeDaVez) {
        const form = criarEl('form', 'det-form-pista');
        const inp = criarEl('input');
        inp.id = 'det-pista';
        inp.placeholder = 'Sua dica (1 palavra)';
        inp.maxLength = 30;
        inp.autocomplete = 'off';
        inp.value = rascunhoPista;
        inp.oninput = () => (rascunhoPista = inp.value);
        const sel = criarEl('select');
        for (let n = 1; n <= 9; n++) sel.append(new Option(String(n), String(n)));
        sel.append(new Option('∞', '0'));
        sel.value = rascunhoNumero;
        sel.onchange = () => (rascunhoNumero = sel.value);
        const bt = criarEl('button', 'primario', 'Dar dica');
        form.append(inp, sel, bt);
        form.onsubmit = (ev) => {
          ev.preventDefault();
          acaoJogo('pista', { palavra: inp.value, numero: sel.value });
          rascunhoPista = '';
        };
        barra.append(form);
      } else {
        barra.append(criarEl('span', 'det-espera', '⏳ Esperando o detetive-chefe dar a dica...'));
      }
    } else {
      const pista = criarEl('span', 'det-pista-atual');
      pista.append(criarEl('b', '', e.pista.palavra), criarEl('span', 'det-num', e.pista.numero === 0 ? '∞' : String(e.pista.numero)));
      barra.append(pista);
      if (e.pista.chutes < 99) barra.append(criarEl('span', 'det-chutes', `${e.pista.chutes} chute${e.pista.chutes > 1 ? 's' : ''} restante${e.pista.chutes > 1 ? 's' : ''}`));
      if (e.eu.time === e.vez && !e.eu.chefe) {
        barra.append(criarEl('span', 'det-dica', 'Clique 1x para marcar, 2x para revelar'));
        const passar = criarEl('button', 'secundario', 'Passar a vez');
        passar.type = 'button';
        passar.onclick = () => acaoJogo('passar');
        barra.append(passar);
      }
    }
    return barra;
  }

  function desenharLegenda() {
    const l = criarEl('div', 'det-legenda');
    [['verde', 'Provas do Verde'], ['roxo', 'Provas do Roxo'], ['inocente', 'Inocente: passa a vez'],
      ['coringa', '⭐ Coringa: +1 chute'], ['bomba', '💣 Bomba: perde na hora']].forEach(([c, t]) => {
      const item = criarEl('span', 'det-leg');
      item.append(criarEl('i', 'det-leg-cor cor-' + c), textoSpan(t));
      l.append(item);
    });
    return l;
  }

  return { titulo: '🕵️ Bola Detetive', montar, atualizar, evento, desmontar() { clearInterval(relogio); raiz = null; } };
})();
