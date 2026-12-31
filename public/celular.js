'use strict';
// O Distopia no celular: uma tela por vez (canais, galera, você, chat e call), folhas que sobem de baixo,
// o botão "voltar" do aparelho, os gestos e a economia de bateria e de internet.
// O visual fica em celular.css. No computador nada daqui aparece (só a economia de vídeo, em oQueVejo, vale nos dois).

window.Cel = (() => {
  const raiz = document.documentElement;
  const ligado = () => telaDeCelular.matches; // (definido no começo do index.html)
  const nada = () => {};

  // ================= O botão "voltar" do aparelho =================
  // Tudo que abre por cima vira uma camada. O "voltar" fecha a de cima, em vez de sair do site e derrubar a call.
  const camadas = []; // [{ nome, fechar }]
  let noHistorico = history.state?.cel || 0;
  let indo = false;       // esperando o navegador terminar um "voltar" nosso
  let guarda = false;     // na call, um "voltar" a mais avisa antes de sair
  let vez = 0;
  function abrirCamada(nome, fechar) {
    if (camadas.some((c) => c.nome === nome)) return;
    camadas.push({ nome, fechar });
    acertarHistorico();
  }
  function tirarCamada(nome) {
    const i = camadas.findIndex((c) => c.nome === nome);
    if (i < 0) return;
    camadas.splice(i, 1);
    acertarHistorico();
  }
  // (espera um instante: fechar uma folha e já abrir outra tela aproveita o mesmo passo do histórico)
  function acertarHistorico() { clearTimeout(vez); vez = setTimeout(acertarAgora, 0); }
  function acertarAgora() {
    if (indo) return;
    const quer = ligado() ? camadas.length + (guarda ? 1 : 0) : 0;
    while (noHistorico < quer) history.pushState({ cel: ++noHistorico }, '');
    if (noHistorico > quer) {
      const passos = noHistorico - quer;
      noHistorico = quer;
      indo = true;
      history.go(-passos);
      setTimeout(() => { if (indo) { indo = false; acertarAgora(); } }, 700);
    }
  }
  window.addEventListener('popstate', (e) => {
    const n = e.state?.cel || 0;
    if (indo) { indo = false; noHistorico = n; return acertarAgora(); }
    let voltou = noHistorico - n;
    noHistorico = n;
    for (; voltou > 0; voltou--) {
      const c = camadas.pop();
      if (c) { c.fechar(); continue; }
      if (guarda) {
        guarda = false;
        aviso({ texto: 'Você está na call. Aperte voltar de novo para sair do Distopia.', icone: 'phone-off', dur: 3500 });
      }
    }
    acertarHistorico();
  });
  // depois do aviso, qualquer toque na página arma a proteção de novo
  document.addEventListener('click', () => { if (canalVoz && !guarda && ligado()) { guarda = true; acertarHistorico(); } });

  // ================= Telas =================
  const ABAS = ['canais', 'galera', 'voce'];
  const nomeTela = (c) => (c.nome.startsWith('tela:') ? c.nome.slice(5) : null);
  const tela = () => { for (let i = camadas.length - 1; i >= 0; i--) if (nomeTela(camadas[i])) return nomeTela(camadas[i]); return 'canais'; };
  function ir(nova) {
    if (!ligado() || (nova === 'call' && !canalVoz)) return;
    fecharFolhas();
    if (nova !== tela()) {
      // já passou por ela: volta até lá. As abas começam a pilha do zero
      let i = camadas.findIndex((c) => c.nome === 'tela:' + nova);
      if (i < 0 && ABAS.includes(nova)) i = -1; else if (i < 0) i = camadas.length;
      const saem = camadas.splice(i + 1).filter((c) => !nomeTela(c));
      saem.forEach((c) => c.fechar());
      if (nova !== 'canais' && !camadas.some((c) => c.nome === 'tela:' + nova)) camadas.push({ nome: 'tela:' + nova, fechar: mostrarTela });
      acertarHistorico();
    }
    mostrarTela();
  }
  function mostrarTela() {
    const t = tela();
    const mudou = raiz.dataset.tela !== t;
    raiz.dataset.tela = t;
    for (const b of document.querySelectorAll('.barra-cel [data-ir-tela]')) {
      b.classList.toggle('ativa', b.dataset.irTela === t);
      if (b.dataset.irTela === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    }
    if (!ligado()) return;
    if (t !== 'chat') { document.activeElement?.blur?.(); $('#painel-figs').hidden = true; }
    if (t !== 'call') desampliar();
    if (mudou && t === 'chat') {
      const box = $('#mensagens');
      if (grudado) box.scrollTop = box.scrollHeight;
      lerCanal();
    }
    if (mudou && t === 'voce') desenharVoce();
    oQueVejo();
    manterAcesa();
  }
  function lerCanal() {
    if (!canalTexto || !naoLidas[canalTexto]) return;
    naoLidas[canalTexto] = 0;
    desenharCanais();
    atualizarTitulo();
  }
  document.querySelectorAll('.barra-cel [data-ir-tela]').forEach((b) => (b.onclick = () => ir(b.dataset.irTela)));
  $('#bt-voltar-chat').onclick = () => voltarDe('chat');
  $('#bt-call-min').onclick = () => (foco ? desampliar() : voltarDe('call'));
  $('#bt-chat-call').onclick = () => ir('chat');
  $('#painel-voz .conectado').addEventListener('click', () => ir('call'));
  // sai desta tela e volta para a que estava por baixo
  function voltarDe(t) {
    const i = camadas.findIndex((c) => c.nome === 'tela:' + t);
    if (i < 0) return;
    camadas.splice(i).forEach((c) => !nomeTela(c) && c.fechar());
    acertarHistorico();
    mostrarTela();
  }

  // ================= Call =================
  let voltarNaCall = null; // depois de uma queda de conexão: a pessoa estava olhando a call?
  function entrouNaCall() {
    raiz.classList.add('em-call');
    if (!ligado()) return;
    guarda = true;
    acertarHistorico();
    if (voltarNaCall === false) { voltarNaCall = null; return; }
    voltarNaCall = null;
    ir('call');
  }
  function saiuDaCall(queda) {
    raiz.classList.remove('em-call', 'com-jogo', 'musica-aberta');
    guarda = false;
    voltarNaCall = queda ? tela() === 'call' : null;
    fecharFolhas();
    desampliar();
    tirarCamada('tela:call'); // quem estava no chat continua nele
    acertarHistorico();
    mostrarTela();
  }
  let ultimoN = -1;
  function desenhouVideos(quantos) {
    const g = $('#grade');
    g.dataset.n = Math.min(quantos, 7);
    g.style.setProperty('--pessoas', quantos);
    g.style.setProperty('--telas', g.querySelectorAll('.tile.tela').length || 1);
    g.classList.toggle('muitos', quantos > 6);
    // os amigos primeiro, você por último; com número ímpar, o primeiro ocupa a linha inteira
    const pessoas = [...g.querySelectorAll('.tile.pessoa')];
    const primeiro = pessoas.find((t) => t.dataset.id !== eu);
    for (const t of pessoas) {
      if (ligado() && t.dataset.id === eu) t.style.order = 2;
      t.classList.toggle('larga', t === primeiro && (quantos === 3 || quantos === 5));
    }
    $('#call-nome').textContent = info?.canaisVoz.find((c) => c.id === canalVoz)?.nome || '';
    $('#call-gente').textContent = quantos === 1 ? 'Só você' : quantos + ' pessoas';
    $('#bt-virar-cam').hidden = !camStream || !podeVirar;
    if (foco && !foco.isConnected) desampliar();
    if (quantos !== ultimoN) { ultimoN = quantos; virouAparelho(); }
    oQueVejo();
    manterAcesa();
    atualizarFolha();
  }
  function mudouJogo(aberto) {
    raiz.classList.toggle('com-jogo', aberto);
    if (aberto) desampliar(); else soJogo(false);
    oQueVejo();
    manterAcesa();
  }
  // Só o jogo na tela, deitado se der (a corrida do Bola Kart entra assim sozinha; nos outros, é pelos três pontinhos)
  function soJogo(ligar, deitado) {
    if (!ligado()) return;
    raiz.classList.toggle('so-jogo', ligar);
    if (ligar) { abrirCamada('so-jogo', () => soJogo(false)); if (deitado !== undefined && navigator.userActivation?.isActive !== false) deitar(deitado); }
    else { tirarCamada('so-jogo'); sairDaTelaCheia(); }
  }
  $('#bt-jogo-call-min').onclick = () => voltarDe('call');
  $('#bt-jogo-mais').onclick = (e) => { e.stopPropagation(); abrirFolha(folhaJogo); };
  function folhaJogo() {
    if (!jogoAtual) return null;
    const cheio = raiz.classList.contains('so-jogo');
    const vol = document.createElement('label');
    vol.className = 'folha-volume';
    const faixa = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 100, value: $('#vol-trilha').value });
    faixa.oninput = () => { $('#vol-trilha').value = faixa.value; $('#vol-trilha').dispatchEvent(new Event('input')); };
    vol.append(icone('volume-2'), faixa);
    return {
      titulo: jogoAtual.modulo.titulo,
      grupos: [[
        { icone: cheio ? 'minimize-2' : 'maximize-2', texto: cheio ? 'Sair da tela cheia' : 'Jogar em tela cheia', acao: () => (cheio ? soJogo(false) : soJogo(true, !!jogoAtual.modulo.deitado)) },
        { icone: 'video', texto: 'Ver as câmeras', sub: 'O jogo continua aberto para você voltar', acao: () => $('#bt-jogo-min').click() },
        cheio && { icone: micAtivo() ? 'mic' : 'mic-off', texto: 'Microfone', chave: micAtivo(), acao: alternarMic },
      ], [
        { icone: 'music', texto: 'Trilha sonora', chave: trilhaLigada(), acao: () => $('#bt-trilha').click() },
        { icone: 'camera', texto: 'Câmeras nas fotos', chave: camNasFotos(), acao: () => $('#bt-cam-fotos').click() },
      ], [
        { icone: 'x', texto: 'Fechar o jogo para todos', perigo: true, acao: () => $('#bt-jogo-fechar').click() },
      ]],
      solto: trilhaLigada() ? vol : null,
    };
  }
  let podeVirar = true;
  $('#bt-virar-cam').onclick = () => virarCam();
  $('#bt-call-volumes').onclick = (e) => { e.stopPropagation(); $('#bt-volumes').click(); };
  $('#bt-mais').onclick = (e) => { e.stopPropagation(); abrirFolha(folhaMais); };

  // Só pede aos amigos o vídeo que está na tela: quem está no chat, com o celular no bolso, ou com um jogo em tela
  // cheia na frente do Distopia, não gasta processador nem internet com imagem (de ninguém dos dois lados).
  // A voz continua. Quadro pequeno recebe imagem pequena, e carinha de jogo recebe uma menor ainda.
  //   cam: 0 nada, 1 pequena, 2 grande (mini: do tamanho de uma foto de perfil)   tela: 0 ou 1
  let escondidoDesde = 0; // no computador, só descansa depois de uns segundos (trocar de janela rapidinho não pisca nada)
  const NADA = { cam: 0, tela: 0 };
  function oQueVejo() {
    if (!canalVoz || !socket?.connected) return;
    const naFrente = ligado() ? tela() === 'call' && !document.hidden : !(escondidoDesde && performance.now() - escondidoDesde > 3800);
    for (const par of pares.values()) {
      if (par.pc.connectionState !== 'connected') continue; // avisa assim que conectar (voz.js)
      const v = naFrente ? vejoDe(par.id) : NADA;
      const texto = v.cam + (v.mini ? 'm' : '') + v.tela;
      if (par.pedi === texto || (!par.pedi && texto === '21')) continue;
      par.pedi = texto;
      socket.emit('sinal', { para: par.id, dados: { vejo: v } });
    }
  }
  function vejoDe(id) {
    if (jogoNaFrente()) return { cam: camNasFotos() ? 1 : 0, mini: true, tela: 0 };
    const cam = tiles.get('u:' + id), tel = tiles.get('s:' + id);
    if (!ligado()) return { cam: tamanhoNoPc(cam, 520), tela: tamanhoNoPc(tel, 0) ? 1 : 0 };
    if (foco) return { cam: foco === cam ? 2 : 0, tela: foco === tel ? 1 : 0 };
    return { cam: ultimoN <= 2 && !$('#grade').classList.contains('com-tela') ? 2 : 1, tela: 1 };
  }
  // 0 não aparece, 1 pequeno, 2 grande
  function tamanhoNoPc(t, grande) {
    if (!t || !t.isConnected) return 2; // ainda vai ser desenhado
    const cheia = document.fullscreenElement;
    if (cheia) return cheia === t ? 2 : 0;
    const r = t.getBoundingClientRect(), g = $('#grade').getBoundingClientRect();
    if (!r.width || !g.height) return 2;
    if (r.bottom <= g.top + 4 || r.top >= g.bottom - 4) return 0; // rolou para fora
    return r.width * (window.devicePixelRatio || 1) >= grande ? 2 : 1;
  }
  // a janela, a grade ou o chat mudaram de tamanho: espera assentar e confere
  let conferindo = 0;
  const conferirVejo = () => { if (canalVoz && !conferindo) conferindo = setTimeout(() => { conferindo = 0; oQueVejo(); }, 250); };
  new ResizeObserver(conferirVejo).observe($('#grade'));
  $('#grade').addEventListener('scroll', conferirVejo, { passive: true });
  document.addEventListener('fullscreenchange', conferirVejo);
  document.addEventListener('visibilitychange', () => {
    escondidoDesde = document.hidden ? performance.now() : 0;
    if (document.hidden && !ligado()) setTimeout(oQueVejo, 4000);
  });
  const jogoNaFrente = () => typeof jogoAtual === 'object' && !!jogoAtual && !jogoEscondido;

  // A tela do celular não apaga enquanto você assiste ou joga na call
  let trava = null, pedindoTrava = false;
  async function manterAcesa() {
    const vendo = ligado() && canalVoz && !document.hidden && tela() === 'call'
      && (jogoNaFrente() || !!document.querySelector('#grade .tile.com-video'));
    if (vendo && !trava && !pedindoTrava && navigator.wakeLock) {
      pedindoTrava = true;
      try { trava = await navigator.wakeLock.request('screen'); trava.addEventListener('release', () => (trava = null)); } catch { /* bateria fraca: o aparelho não deixa */ }
      pedindoTrava = false;
    } else if (!vendo && trava) { trava.release().catch(nada); trava = null; }
  }
  document.addEventListener('visibilitychange', () => {
    oQueVejo();
    manterAcesa();
    if (document.hidden || !ligado()) return;
    if (tela() === 'chat') lerCanal();
    if (canalVoz && musica?.atual) sincronizarMusica(); // o aparelho pausa o vídeo com a tela apagada
  });

  // ================= Folhas que sobem de baixo =================
  const folha = $('#folha'), sombra = $('#sombra-cel');
  let montarFolha = null;
  function abrirFolha(montar) {
    if (!ligado()) return;
    montarFolha = montar;
    folha.scrollTop = 0;
    desenharFolha();
    folha.hidden = false;
  }
  function fecharFolha() { folha.hidden = true; }
  const atualizarFolha = () => { if (!folha.hidden && montarFolha) desenharFolha(); };
  function desenharFolha() {
    const f = montarFolha();
    if (!f) return fecharFolha();
    folha.replaceChildren();
    if (f.titulo) folha.append(criarEl('div', 'folha-titulo', f.titulo));
    if (f.trecho) folha.append(criarEl('div', 'folha-trecho', f.trecho));
    if (f.atalhos) {
      const g = criarEl('div', 'folha-atalhos');
      for (const a of f.atalhos) {
        const b = botaoIcone(a.icone, '', a.ligado ? 'ligado' : '');
        b.append(textoSpan(a.texto));
        b.onclick = () => { fecharFolha(); a.acao(); };
        g.append(b);
      }
      folha.append(g);
    }
    for (const grupo of f.grupos || []) {
      const g = criarEl('div', 'lista-toque');
      for (const l of grupo) if (l) g.append(linhaFolha(l));
      if (g.children.length) folha.append(g);
    }
    if (f.solto) folha.append(f.solto);
  }
  function linhaFolha(l) {
    const b = document.createElement('button');
    b.type = 'button';
    if (l.perigo) b.className = 'perigo-linha';
    const t = textoSpan(l.texto);
    if (l.sub) t.append(criarEl('small', '', l.sub));
    b.append(icone(l.icone), t);
    if (l.chave !== undefined) {
      b.setAttribute('role', 'switch');
      b.setAttribute('aria-checked', !!l.chave);
      b.append(criarEl('i', 'chave'));
      b.onclick = () => { l.acao(); setTimeout(atualizarFolha, 0); };
    } else {
      if (l.marcado) b.append(icone('check')); else if (l.seta) b.append(icone('chevron-right'));
      b.onclick = () => { if (!l.fica) fecharFolha(); l.acao(); };
    }
    b.disabled = !!l.apagado;
    return b;
  }
  folha.addEventListener('click', (e) => e.stopPropagation());
  // as outras janelinhas do programa (volumes, sons, pessoa, qualidade) também viram folhas no celular
  const paineis = [folha, $('#painel-soundboard'), $('#painel-volumes'), $('#cartao-usuario'), $('#painel-qualidade'), $('#painel-figs'), $('#visualizador')];
  const semSombra = ['painel-figs', 'visualizador'];
  function fecharPainel(el) { if (el.id === 'painel-qualidade') fecharPainelQualidade(); else el.hidden = true; }
  function acertarFolhas() {
    let sombrear = false;
    for (const el of paineis) {
      const aberta = ligado() && !el.hidden;
      if (aberta) abrirCamada('folha:' + el.id, () => fecharPainel(el)); else tirarCamada('folha:' + el.id);
      if (aberta && !semSombra.includes(el.id)) sombrear = true;
    }
    sombra.hidden = !sombrear || !ligado();
  }
  const olho = new MutationObserver(acertarFolhas);
  paineis.forEach((el) => olho.observe(el, { attributes: true, attributeFilter: ['hidden'] }));
  function fecharFolhas() {
    for (const el of paineis) if (!el.hidden) fecharPainel(el);
    fecharMusica();
  }
  sombra.addEventListener('click', (e) => { e.stopPropagation(); fecharFolhas(); });
  // janelas (configurações, perfil, jogos): o "voltar" e o toque fora também fecham
  document.querySelectorAll('dialog').forEach((d) => {
    new MutationObserver(() => {
      if (d.open && ligado()) abrirCamada('janela:' + d.id, () => d.close()); else tirarCamada('janela:' + d.id);
    }).observe(d, { attributes: true, attributeFilter: ['open'] });
    d.addEventListener('click', (e) => { if (ligado() && e.target === d) d.close(); });
  });

  function abrirMusica() {
    raiz.classList.add('musica-aberta');
    abrirCamada('musica', fecharMusica);
    acertarFolhas();
    sincronizarMusica();
  }
  // (o painel da música mora dentro do app: a sombra dele também, ver celular.css)
  $('#app').addEventListener('click', (e) => { if (e.target === e.currentTarget) fecharMusica(); });
  function fecharMusica() {
    if (!raiz.classList.contains('musica-aberta')) return;
    raiz.classList.remove('musica-aberta');
    tirarCamada('musica');
    acertarFolhas();
  }

  // o navegador não deixou a música começar sozinha: no celular o botão fica dentro da folha, então avisa
  function musicaParada() {
    if (!ligado() || raiz.classList.contains('musica-aberta')) return;
    aviso({ texto: 'Toque aqui para ouvir a música da sala.', icone: 'music', dur: 14000, acao: abrirMusica });
  }

  // ----- Folha "mais" da call -----
  let aparelhosDeSom = [];
  const atualizarAparelhos = async () => {
    try { aparelhosDeSom = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId && d.label); } catch { aparelhosDeSom = []; }
    atualizarFolha();
  };
  navigator.mediaDevices?.addEventListener?.('devicechange', () => { if (!folha.hidden) atualizarAparelhos(); });
  // no celular, escolher o microfone também escolhe por onde o som sai
  const NOMES_SOM = [[/speakerphone/i, 'Viva-voz'], [/earpiece/i, 'Encostado no ouvido'], [/bluetooth/i, 'Fone Bluetooth'], [/wired|headset/i, 'Fone com fio'], [/usb/i, 'Fone USB'], [/^default|^padr/i, 'Automático']];
  const nomeSom = (d) => { const n = NOMES_SOM.find(([r]) => r.test(d.label)); return n ? n[1] : d.label; };
  const somAtual = () => aparelhosDeSom.find((d) => d.deviceId === (micCru?.getSettings().deviceId || guardar.get('mic')));
  function folhaSom() {
    return {
      titulo: 'Microfone e som',
      grupos: [aparelhosDeSom.map((d) => ({
        icone: /bluetooth/i.test(d.label) ? 'bluetooth' : /earpiece/i.test(d.label) ? 'ear' : /speaker/i.test(d.label) ? 'speaker' : 'headphones',
        texto: nomeSom(d), marcado: d === somAtual(),
        acao: () => { const s = $('#sel-mic'); if (![...s.options].some((o) => o.value === d.deviceId)) s.append(new Option(d.label, d.deviceId)); s.value = d.deviceId; s.dispatchEvent(new Event('change')); },
      }))],
    };
  }
  let olhouSom = 0;
  function folhaMais() {
    if (!canalVoz) return null;
    if (Date.now() - olhouSom > 4000) { olhouSom = Date.now(); atualizarAparelhos(); }
    const tocando = musica && musica.atual;
    return {
      atalhos: [
        { icone: 'gamepad-2', texto: jogoAtual ? 'Ver o jogo' : 'Jogos', ligado: !!jogoAtual, acao: () => $('#bt-jogos').click() },
        { icone: 'music', texto: 'Música', ligado: !!tocando, acao: abrirMusica },
        { icone: 'drum', texto: 'Sons', acao: () => $('#bt-soundboard').click() },
        { icone: 'sliders-horizontal', texto: 'Volumes', acao: () => $('#bt-volumes').click() },
      ],
      grupos: [[
        { icone: surdo ? 'headphone-off' : 'headphones', texto: 'Ensurdecer', sub: 'Você não ouve ninguém', chave: surdo, acao: alternarSurdo },
        AntiRuido.funciona && { icone: 'anti-ruido', texto: ligandoFiltro ? 'Ligando o anti-ruído...' : 'Anti-ruído', sub: micStream ? 'Tira o barulho do seu microfone' : 'Você entrou sem microfone', chave: querAntiRuido(), apagado: !micStream, acao: alternarAntiRuido },
      ], [
        camStream && podeVirar && { icone: 'switch-camera', texto: 'Virar a câmera', acao: () => virarCam() },
        aparelhosDeSom.length > 1 && { icone: 'speaker', texto: 'Microfone e som', sub: somAtual() ? nomeSom(somAtual()) : '', seta: true, acao: () => abrirFolha(folhaSom) },
        temTela && { icone: 'monitor-up', texto: telaStream ? 'Parar de transmitir a tela' : 'Transmitir a tela', acao: () => $('#bt-tela').click() },
        { icone: 'settings', texto: 'Configurações', seta: true, acao: () => $('#bt-config').click() },
      ]],
    };
  }

  // ================= Segurar o dedo =================
  // Ao soltar o dedo, o navegador às vezes ainda manda um "clique" no que apareceu embaixo dele (a folha): esse não vale
  let segurou = false;
  document.addEventListener('pointerdown', () => (segurou = false), true);
  document.addEventListener('click', (e) => { if (segurou) { segurou = false; e.stopPropagation(); e.preventDefault(); } }, true);
  function aoSegurar(el, seletor, fazer) {
    let espera = 0, alvo = null, x = 0, y = 0;
    const parar = () => { clearTimeout(espera); alvo?.classList.remove('segurando'); alvo = null; };
    el.addEventListener('pointerdown', (e) => {
      parar();
      if (!ligado() || e.button || e.target.closest('a, button, input, textarea, video[controls]')) return;
      alvo = e.target.closest(seletor);
      if (!alvo) return;
      [x, y] = [e.clientX, e.clientY];
      const este = alvo;
      espera = setTimeout(() => { segurou = true; parar(); navigator.vibrate?.(12); fazer(este); }, 420);
      setTimeout(() => alvo === este && este.classList.add('segurando'), 120);
    });
    el.addEventListener('pointermove', (e) => { if (alvo && Math.hypot(e.clientX - x, e.clientY - y) > 9) parar(); });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, parar);
    // o menu do próprio navegador não aparece por cima
    el.addEventListener('contextmenu', (e) => { if (ligado() && e.target.closest(seletor) && !e.target.closest('a')) e.preventDefault(); });
  }
  aoSegurar($('#mensagens'), '.msg', (el) => {
    const m = (historico[canalTexto] || []).find((x) => x.id === el.dataset.id);
    if (!m) return;
    const link = /https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/.exec(m.texto || '')?.[0];
    const copiar = (t, ok) => navigator.clipboard.writeText(t).then(() => aviso({ texto: ok, icone: 'copy', dur: 2000 }), () => aviso({ texto: 'O navegador não deixou copiar.', icone: 'triangle-alert' }));
    abrirFolha(() => ({
      titulo: m.autor, trecho: m.texto || (m.img ? 'Imagem' : 'Figurinha'),
      grupos: [[
        { icone: 'reply', texto: 'Responder', acao: () => comecarResposta(m) },
        m.texto && { icone: 'copy', texto: 'Copiar texto', acao: () => copiar(m.texto, 'Texto copiado.') },
        link && { icone: 'link', texto: 'Copiar link', acao: () => copiar(link, 'Link copiado.') },
        m.img && { icone: 'image', texto: 'Ver a imagem', acao: () => abrirVisualizador(m.img) },
        m.autor === meuNome && !m.fig && { icone: 'pencil', texto: 'Editar', acao: () => editarMensagem(m) },
        m.autor === meuNome && { icone: 'trash-2', texto: 'Apagar', perigo: true, acao: () => apagarMensagem(m) },
      ]],
    }));
  });
  aoSegurar($('.canais'), '.canal', (el) => {
    const c = info && [...info.canaisTexto, ...info.canaisVoz].find((x) => x.id === el.dataset.canal);
    if (c) abrirFolha(() => ({ titulo: c.nome, grupos: [[{ icone: 'pencil', texto: 'Mudar o nome', acao: () => renomearCanal(c) }]] }));
  });
  aoSegurar($('#grade'), '.tile', (el) => el.dataset.nome && abrirCartao(el.dataset.nome, el));
  aoSegurar($('#grade-figs'), '.fig-item', (el) => {
    const f = figurinhas.find((x) => x.id === el.dataset.fig);
    if (f && f.autor === meuNome) abrirFolha(() => ({ titulo: 'Sua figurinha', grupos: [[{ icone: 'trash-2', texto: 'Apagar para todo mundo', perigo: true, acao: () => socket.emit('apagar-figurinha', f.id) }]] }));
  });

  // ================= Deslizar =================
  // No chat: para a direita volta aos canais; uma mensagem para a esquerda responde. Nos canais: para a esquerda abre o chat.
  let g = null;
  document.addEventListener('touchstart', (e) => {
    g = null;
    if (!ligado() || e.touches.length > 1 || !sombra.hidden || document.querySelector('dialog[open]')) return;
    const t = tela();
    const de = t === 'chat' && e.target.closest('.mensagens, .topo-chat') ? 'chat' : t === 'canais' && e.target.closest('.canais') ? 'canais' : null;
    if (!de || e.target.closest('pre, input, textarea')) return;
    g = { de, x: e.touches[0].clientX, y: e.touches[0].clientY, em: performance.now(), dx: 0, msg: e.target.closest('.msg') };
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!g || e.touches.length > 1) return;
    const dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y;
    if (!g.faz) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { g = null; return; }
      if (Math.abs(dx) < 14 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
      g.faz = g.de === 'chat' ? (dx > 0 ? 'voltar' : g.msg && 'responder') : dx < 0 && 'abrir';
      if (!g.faz) { g = null; return; }
      if (g.faz !== 'responder') raiz.classList.add('puxando');
    }
    g.dx = dx;
    if (g.faz === 'responder') { g.msg.style.transform = `translateX(${Math.max(-76, Math.min(0, dx))}px)`; return; }
    raiz.style.setProperty('--puxado', Math.max(0, Math.min(innerWidth, g.faz === 'voltar' ? dx : innerWidth + dx)) + 'px');
  }, { passive: true });
  function soltou() {
    if (!g || !g.faz) { g = null; return; }
    const { faz, dx, em, msg } = g;
    g = null;
    const rapido = Math.abs(dx) / (performance.now() - em) > 0.45 && Math.abs(dx) > 40;
    if (faz === 'responder') {
      msg.style.transition = 'transform .16s';
      msg.style.transform = '';
      setTimeout(() => (msg.style.transition = ''), 200);
      const m = dx < -56 && (historico[canalTexto] || []).find((x) => x.id === msg.dataset.id);
      if (m) { navigator.vibrate?.(8); comecarResposta(m); }
      return;
    }
    const passou = rapido || Math.abs(dx) > innerWidth * 0.36;
    raiz.classList.remove('puxando');
    if (passou) { if (faz === 'voltar') voltarDe('chat'); else ir('chat'); }
  }
  document.addEventListener('touchend', soltou);
  document.addEventListener('touchcancel', soltou);

  // ================= Quadro ampliado (câmera ou tela de alguém) =================
  let foco = null, focoSozinho = false, sumir = 0, usouTelaCheia = false;
  function ampliar(t, sozinho) {
    if (!ligado() || foco === t) return;
    foco?.classList.remove('foco');
    foco = t;
    focoSozinho = !!sozinho;
    t.classList.add('foco');
    raiz.classList.add('com-foco');
    trocarIcone($('#bt-call-min'), 'minimize-2');
    abrirCamada('foco', desampliar);
    zoom(t, 1, 0, 0);
    mostrarBotoes();
    oQueVejo();
  }
  function desampliar() {
    if (!foco) return;
    zoom(foco, 1, 0, 0);
    foco.classList.remove('foco');
    foco = null;
    clearTimeout(sumir);
    raiz.classList.remove('com-foco', 'limpo');
    trocarIcone($('#bt-call-min'), 'chevron-down');
    tirarCamada('foco');
    sairDaTelaCheia();
    oQueVejo();
  }
  function mostrarBotoes() {
    raiz.classList.remove('limpo');
    clearTimeout(sumir);
    sumir = setTimeout(() => foco && raiz.classList.add('limpo'), 3500);
  }
  // Tela cheia de verdade, deitada quando o vídeo é deitado (o iPhone não deixa: lá é só virar o aparelho)
  async function telaCheia(t) {
    if (foco === t && document.fullscreenElement) return desampliar();
    ampliar(t);
    const v = t.querySelector('video');
    await deitar(v.videoWidth >= v.videoHeight);
  }
  async function deitar(deitado) {
    if (!raiz.requestFullscreen) return;
    usouTelaCheia = true;
    try { await raiz.requestFullscreen({ navigationUI: 'hide' }); } catch { usouTelaCheia = false; return; }
    if (deitado) try { await screen.orientation.lock('landscape'); } catch { /* aparelho sem trava de rotação */ }
  }
  function sairDaTelaCheia() {
    if (!usouTelaCheia) return;
    usouTelaCheia = false;
    try { screen.orientation.unlock(); } catch { /* ok */ }
    if (document.fullscreenElement) document.exitFullscreen().catch(nada);
  }
  // saiu da tela cheia pelo próprio aparelho
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement || !usouTelaCheia) return;
    usouTelaCheia = false;
    try { screen.orientation.unlock(); } catch { /* ok */ }
    desampliar();
    if (raiz.classList.contains('so-jogo')) soJogo(false);
  });
  // virou o aparelho com alguém transmitindo a tela: ela ocupa tudo. Desvirou: volta
  const deitada = matchMedia('(orientation: landscape)');
  function virouAparelho() {
    if (!ligado() || !canalVoz || jogoNaFrente() || tela() !== 'call' || !matchMedia('(pointer: coarse)').matches) return;
    if (deitada.matches && !foco) { const t = document.querySelector('#grade .tile.tela.com-video'); if (t) ampliar(t, true); }
    else if (!deitada.matches && foco && focoSozinho) desampliar();
  }
  deitada.addEventListener('change', () => setTimeout(virouAparelho, 60));

  // toque amplia; no ampliado, o toque mostra ou esconde os botões; dois dedos dão zoom (para ler a tela de um amigo)
  const estado = { z: 1, x: 0, y: 0 };
  function zoom(t, z, x, y) {
    const limite = (tam) => (tam * (z - 1)) / 2;
    estado.z = z;
    estado.x = Math.max(-limite(t.clientWidth), Math.min(limite(t.clientWidth), x));
    estado.y = Math.max(-limite(t.clientHeight), Math.min(limite(t.clientHeight), y));
    const v = t.querySelector('video');
    v.style.setProperty('--zz', z);
    v.style.setProperty('--zx', estado.x + 'px');
    v.style.setProperty('--zy', estado.y + 'px');
  }
  const dedos = new Map();
  let gesto = null, mexeu = false;
  const grade = $('#grade');
  grade.addEventListener('pointerdown', (e) => {
    if (!foco || !foco.contains(e.target) || e.target.closest('button, input')) return;
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (dedos.size === 1) mexeu = false;
    comecarGesto();
  });
  function comecarGesto() {
    const p = [...dedos.values()];
    if (!p.length) { gesto = null; return; }
    const cx = p.reduce((s, d) => s + d.x, 0) / p.length, cy = p.reduce((s, d) => s + d.y, 0) / p.length;
    gesto = { n: p.length, cx, cy, abre: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0, ...estado };
  }
  grade.addEventListener('pointermove', (e) => {
    if (!foco || !dedos.has(e.pointerId)) return;
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...dedos.values()];
    const cx = p.reduce((s, d) => s + d.x, 0) / p.length, cy = p.reduce((s, d) => s + d.y, 0) / p.length;
    if (Math.hypot(cx - gesto.cx, cy - gesto.cy) > 8 || p.length > 1) mexeu = true;
    if (!mexeu) return;
    const r = foco.getBoundingClientRect();
    let z = gesto.z;
    if (p.length > 1 && gesto.abre) z = Math.max(1, Math.min(6, (gesto.z * Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)) / gesto.abre));
    // o ponto que estava embaixo dos dedos continua embaixo deles
    const meioX = r.left + r.width / 2, meioY = r.top + r.height / 2;
    zoom(foco, z, cx - meioX - ((gesto.cx - meioX - gesto.x) * z) / gesto.z, cy - meioY - ((gesto.cy - meioY - gesto.y) * z) / gesto.z);
  });
  for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, (e) => { if (dedos.delete(e.pointerId)) comecarGesto(); });
  let ultimoToque = 0;
  grade.addEventListener('click', (e) => {
    if (!ligado() || e.target.closest('button, input, .acoes-tela, .vol-tela')) return;
    const t = e.target.closest('.tile');
    if (!t) return;
    if (!foco) return ampliar(t);
    if (mexeu) { mexeu = false; return; }
    const agora = performance.now();
    if (agora - ultimoToque < 300) { // dois toques: aproxima onde tocou, ou volta ao normal
      ultimoToque = 0;
      const r = foco.getBoundingClientRect();
      if (estado.z > 1.05) zoom(foco, 1, 0, 0);
      else zoom(foco, 2.5, (r.left + r.width / 2 - e.clientX) * 1.5, (r.top + r.height / 2 - e.clientY) * 1.5);
      return;
    }
    ultimoToque = agora;
    if (raiz.classList.contains('limpo')) mostrarBotoes(); else { clearTimeout(sumir); raiz.classList.add('limpo'); }
  });

  // ================= Teclado e tamanho da tela =================
  const vv = window.visualViewport;
  let alturaCheia = 0, larguraCheia = 0, grudado = true;
  function medirTela() {
    if (!vv || !ligado() || vv.scale > 1.05) return;
    if (Math.abs(vv.width - larguraCheia) > 4) { larguraCheia = vv.width; alturaCheia = 0; } // virou o aparelho
    const h = Math.round(vv.height);
    alturaCheia = Math.max(alturaCheia, h);
    raiz.style.setProperty('--alto', h + 'px');
    raiz.classList.toggle('teclado', alturaCheia - h > 130);
    if (vv.offsetTop > 1 || window.scrollY) window.scrollTo(0, 0);
  }
  vv?.addEventListener('resize', medirTela);
  vv?.addEventListener('scroll', medirTela);
  const box = $('#mensagens');
  box.addEventListener('scroll', () => { if (box.clientHeight) grudado = box.scrollHeight - box.scrollTop - box.clientHeight < 60; }, { passive: true });
  new ResizeObserver(() => { if (grudado && ligado()) box.scrollTop = box.scrollHeight; }).observe(box);
  // tocar em "enviar" não fecha o teclado
  $('.bt-enviar').addEventListener('mousedown', (e) => { if (ligado()) e.preventDefault(); });
  $('#bt-figurinhas').addEventListener('click', () => { if (ligado() && !$('#painel-figs').hidden) $('#in-msg').blur(); });
  $('#in-msg').addEventListener('focus', () => { if (ligado()) $('#painel-figs').hidden = true; });

  // ================= Tela "Você" =================
  async function desenharVoce() {
    if (!meuNome || !ligado()) return;
    preencherAvatar($('#voce-avatar'), meuNome);
    $('#voce-nome').textContent = meuNome;
    $('#voce-status').textContent = $('#eu-status').textContent;
    const r = registroDe(await pedirEstatisticas(), meuNome) || {};
    $('#voce-estat').replaceChildren(...[[formatarDuracao(r.call), 'em call'], [formatarDuracao(r.jogando), 'jogando'], [String(somaVitorias(r)), 'vitórias']]
      .map(([v, t]) => { const d = document.createElement('div'); d.append(criarEl('b', '', v), criarEl('small', '', t)); return d; }));
  }
  document.querySelectorAll('[data-voce]').forEach((b) => (b.onclick = () => {
    if (b.dataset.voce === 'config') return $('#bt-config').click();
    $('#bt-perfil').click();
    mostrarAba(b.dataset.voce);
  }));
  function fotoMudou() {
    if (!meuNome) return;
    preencherAvatar($('#barra-avatar'), meuNome);
    if (tela() === 'voce') desenharVoce();
  }

  // ----- Colocar na tela inicial (abre sem a barra do navegador) -----
  let convite = null;
  const jaInstalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  $('#bt-instalar').hidden = jaInstalado();
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); convite = e; });
  window.addEventListener('appinstalled', () => ($('#bt-instalar').hidden = true));
  $('#bt-instalar').onclick = async (ev) => {
    ev.stopPropagation();
    if (convite) { const c = convite; convite = null; c.prompt(); return; }
    const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
    abrirFolha(() => ({
      titulo: 'Colocar na tela inicial',
      grupos: [iphone ? [
        { icone: 'share-2', texto: 'Toque em Compartilhar', sub: 'O botão fica na barra do Safari', acao: nada },
        { icone: 'square-plus', texto: 'Escolha "Adicionar à Tela de Início"', acao: nada },
      ] : [
        { icone: 'ellipsis', texto: 'Abra o menu do Chrome', sub: 'Os três pontinhos, no canto de cima', acao: nada },
        { icone: 'download', texto: 'Escolha "Adicionar à tela inicial"', sub: 'Se não aparecer, toque antes em "Abrir no Chrome"', acao: nada },
      ]],
    }));
  };

  // ================= Mensagens não lidas =================
  // está com o chat aberto na frente?
  const lendo = () => !document.hidden && (!ligado() || tela() === 'chat');
  function contarNaoLidas(total) {
    for (const b of document.querySelectorAll('#bt-chat-call .conta, .barra-cel .conta')) { b.hidden = !total; b.textContent = total > 99 ? '99+' : total; }
  }

  // ================= Entrou ou saiu do modo celular (virou o aparelho, mudou a janela) =================
  function mudouModo() {
    raiz.classList.toggle('cel', ligado());
    if (!ligado()) { desampliar(); fecharMusica(); camadas.length = 0; sombra.hidden = true; raiz.classList.remove('teclado'); raiz.style.removeProperty('--alto'); }
    guarda = ligado() && !!canalVoz;
    acertarHistorico();
    medirTela();
    mostrarTela();
    atualizarPainel();
    if (info) desenharMembros();
    if (canalVoz) desenharVideos();
  }
  telaDeCelular.addEventListener('change', mudouModo);
  medirTela();
  mostrarTela();
  acertarHistorico();

  return {
    get ativo() { return ligado(); }, tela, ir, abrirFolha, fecharFolha, atualizarFolha, entrouNaCall, saiuDaCall, desenhouVideos, mudouJogo,
    telaCheia, soJogo, oQueVejo, lendo, contarNaoLidas, fotoMudou, abrirCamada, tirarCamada, musicaParada,
    set podeVirar(v) { podeVirar = v; },
  };
})();
