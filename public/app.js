'use strict';
// Distopia Bolastica — aplicativo no navegador.

const $ = (s) => document.querySelector(s);
const guardar = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignora */ } },
};

let socket = null;
let meuNome = '';
let eu = null;
let info = null;
let iceServers = [];
let usuarios = [];
let canalTexto = null;
let canalVoz = null;
const historico = {};
const naoLidas = {};
let avatares = {}; // chave (apelido em hex) -> versão
let figurinhas = [];
let reelsAtual = { dono: null };   // quem está no Modo Reels na minha sala
let meuReels = false;              // a minha transmissão de tela é o Modo Reels?
let plataformaEscolhida = null;
let membrosVozAntes = { sala: null, ids: new Set() };

// Mídia local
let micStream = null;
let camStream = null;
let telaStream = null;
let mudo = false;
const pares = new Map(); // id -> { pc, polite, fazendoOferta, ignorarOferta, envios, streams }

const temMidia = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
const temTela = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

// ================= Login =================
$('#in-nome').value = guardar.get('nome') || '';
$('#form-login').addEventListener('submit', (e) => {
  e.preventDefault();
  conectar($('#in-nome').value.trim(), $('#in-senha').value);
});

function conectar(nome, senha) {
  $('#erro-login').textContent = 'Conectando…';
  if (socket) { socket.removeAllListeners(); socket.disconnect(); }
  meuNome = nome;
  socket = io({ auth: { nome, senha } });
  if (window.registrarJogos) registrarJogos(socket);

  socket.on('connect_error', (err) => {
    const msgs = {
      'senha-errada': 'Senha errada.',
      'nome-vazio': 'Escolha um apelido.',
      'muitas-tentativas': 'Muitas tentativas erradas. Espere 5 minutos.',
    };
    if (msgs[err.message]) {
      $('#erro-login').textContent = msgs[err.message];
      socket.disconnect();
      $('#tela-login').hidden = false;
      $('#app').hidden = true;
    } else {
      $('#erro-login').textContent = 'Não consegui falar com o servidor. Tentando de novo…';
    }
  });

  socket.on('inicio', (d) => {
    info = d;
    eu = d.eu;
    iceServers = d.iceServers;
    guardar.set('nome', nome);
    document.title = d.nome;
    document.querySelectorAll('.nome-servidor').forEach((el) => (el.textContent = d.nome));
    avatares = d.avatares || {};
    figurinhas = d.figurinhas || [];
    desenharFigurinhas();
    preencherAvatar($('#eu-avatar'), nome);
    for (const k of Object.keys(historico)) delete historico[k];
    Object.assign(historico, d.historico);
    $('#erro-login').textContent = '';
    $('#tela-login').hidden = true;
    $('#app').hidden = false;
    $('#eu-nome').textContent = nome;
    const existe = d.canaisTexto.some((c) => c.id === canalTexto);
    abrirTexto(existe ? canalTexto : d.canaisTexto[0].id);
  });

  socket.on('usuarios', (lista) => {
    usuarios = lista;
    somDeQuemEntrouOuSaiu();
    desenharCanais();
    desenharMembros();
    desenharVideos();
  });

  socket.on('mensagem', ({ canal, m }) => {
    (historico[canal] ||= []).push(m);
    if (canal === canalTexto) {
      const box = $('#mensagens');
      const perto = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
      const arr = historico[canal];
      box.append(elMensagem(m, arr[arr.length - 2]));
      if (perto || m.autor === meuNome) box.scrollTop = box.scrollHeight;
      if (chatRecolhido && canalVoz) { naoLidasRecolhido++; aplicarRecolher(); }
    } else {
      naoLidas[canal] = (naoLidas[canal] || 0) + 1;
      desenharCanais();
    }
  });

  socket.on('canais', (d) => {
    info.canaisTexto = d.canaisTexto;
    info.canaisVoz = d.canaisVoz;
    const atual = info.canaisTexto.find((c) => c.id === canalTexto);
    if (atual) $('#chat-nome').textContent = atual.nome;
    desenharCanais();
    atualizarPainel();
  });

  socket.on('avatares', (a) => {
    avatares = a || {};
    preencherAvatar($('#eu-avatar'), meuNome);
    if ($('#dlg-perfil').open) preencherAvatar($('#perfil-preview'), meuNome);
    abrirTexto(canalTexto, true);
    desenharMembros();
    desenharCanais();
    desenharVideos();
  });

  socket.on('figurinhas', (lista) => {
    figurinhas = lista || [];
    desenharFigurinhas();
  });
  socket.on('aviso', (t) => aviso(String(t)));
  socket.on('reels', (r) => {
    if (r.canal !== canalVoz) return;
    reelsAtual = r;
    if (meuReels && r.dono !== eu) encerrarReelsLocal();
    atualizarPainel();
    desenharVideos();
  });
  socket.on('musica', (m) => { if (m.canal === canalVoz) { musica = m; sincronizarMusica(); } });
  socket.on('connect', acertarRelogio);

  socket.on('pares', (ids) => ids.forEach((id) => criarPar(id)));
  socket.on('par-saiu', (id) => fecharPar(id));
  socket.on('sinal', receberSinal);

  socket.on('disconnect', (motivo) => {
    if (canalVoz) {
      sairVoz(false);
      aviso('A conexão caiu. Entre na sala de voz de novo quando voltar.');
    }
    if (motivo !== 'io client disconnect') aviso('Reconectando ao servidor…');
  });
}

// ================= Canais e chat =================
function desenharCanais() {
  if (!info) return;
  const lt = $('#lista-texto');
  lt.replaceChildren();
  for (const c of info.canaisTexto) {
    const li = document.createElement('li');
    li.className = 'canal' + (c.id === canalTexto ? ' ativo' : '') + (naoLidas[c.id] ? ' nao-lido' : '');
    li.append(textoSpan('# ' + c.nome + (naoLidas[c.id] ? ` (${naoLidas[c.id]})` : ''), 'nome'), botaoLapis(c));
    li.onclick = () => abrirTexto(c.id);
    lt.append(li);
  }
  const lv = $('#lista-voz');
  lv.replaceChildren();
  for (const c of info.canaisVoz) {
    const li = document.createElement('li');
    const titulo = document.createElement('div');
    titulo.className = 'canal' + (c.id === canalVoz ? ' ativo' : '');
    titulo.append(textoSpan('🔊 ' + c.nome, 'nome'), botaoLapis(c));
    titulo.title = 'Entrar na sala de voz';
    titulo.onclick = () => entrarVoz(c.id);
    const ul = document.createElement('ul');
    ul.className = 'na-sala';
    for (const u of usuarios.filter((x) => x.voz === c.id)) {
      const i = document.createElement('li');
      i.append(elAvatar(u.nome, 20), textoSpan((u.mudo ? '🔇 ' : '') + u.nome + (u.camId ? ' 📷' : '')));
      if (u.telaId) {
        const b = document.createElement('span');
        b.className = 'ao-vivo';
        b.textContent = 'AO VIVO';
        i.append(b);
      }
      ul.append(i);
    }
    li.append(titulo, ul);
    lv.append(li);
  }
}

function desenharMembros() {
  $('#qtd-online').textContent = usuarios.length;
  const ul = $('#lista-membros');
  ul.replaceChildren();
  for (const u of [...usuarios].sort((a, b) => a.nome.localeCompare(b.nome))) {
    const li = document.createElement('li');
    const bol = elAvatar(u.nome, 32);
    bol.classList.add('com-bolinha');
    const nome = textoSpan(u.nome, 'nome');
    nome.style.color = cor(u.nome);
    const extra = document.createElement('span');
    extra.className = 'extra';
    extra.textContent = u.voz ? (u.telaId ? '🖥️' : '🔊') : '';
    li.append(bol, nome, extra);
    ul.append(li);
  }
}

function abrirTexto(id, manterRolagem = false) {
  if (!info || !id) return;
  canalTexto = id;
  naoLidas[id] = 0;
  $('#chat-nome').textContent = info.canaisTexto.find((c) => c.id === id).nome;
  const box = $('#mensagens');
  const rolagem = box.scrollTop;
  box.replaceChildren();
  let anterior = null;
  for (const m of historico[id] || []) {
    box.append(elMensagem(m, anterior));
    anterior = m;
  }
  box.scrollTop = manterRolagem ? rolagem : box.scrollHeight;
  desenharCanais();
}

function elMensagem(m, anterior) {
  const agrupar = anterior && anterior.autor === m.autor && m.ts - anterior.ts < 5 * 60 * 1000;
  const d = document.createElement('div');
  d.className = 'msg' + (agrupar ? ' agrupada' : '');
  if (!agrupar) {
    d.append(elAvatar(m.autor, 40));
    const topo = document.createElement('div');
    topo.className = 'msg-topo';
    const autor = document.createElement('b');
    autor.textContent = m.autor;
    autor.style.color = cor(m.autor);
    const hora = document.createElement('time');
    hora.textContent = formatarHora(m.ts);
    topo.append(autor, hora);
    d.append(topo);
  }
  const texto = document.createElement('div');
  texto.className = 'msg-texto';
  if (m.fig) {
    const img = document.createElement('img');
    img.className = 'figurinha';
    img.src = m.fig;
    img.alt = 'figurinha';
    img.loading = 'lazy';
    img.onerror = () => { texto.textContent = '(figurinha apagada)'; texto.classList.add('apagada'); };
    texto.append(img);
  } else {
    texto.textContent = m.texto;
  }
  d.append(texto);
  return d;
}

// ---------- Diminuir o chat durante a call ----------
let chatRecolhido = guardar.get('chat-recolhido') === 'sim';
let naoLidasRecolhido = 0;
function aplicarRecolher() {
  const ativo = chatRecolhido && !!canalVoz;
  $('.principal').classList.toggle('chat-recolhido', ativo);
  const bt = $('#bt-recolher');
  bt.hidden = !canalVoz;
  if (!ativo) naoLidasRecolhido = 0;
  bt.textContent = ativo ? (naoLidasRecolhido ? `💬 ${naoLidasRecolhido} ▲` : 'Mostrar chat ▲') : 'Diminuir chat ▼';
  bt.classList.toggle('tem-novas', ativo && naoLidasRecolhido > 0);
}
$('#bt-recolher').onclick = (e) => {
  e.stopPropagation();
  chatRecolhido = !chatRecolhido;
  guardar.set('chat-recolhido', chatRecolhido ? 'sim' : 'nao');
  aplicarRecolher();
  if (!chatRecolhido) { const box = $('#mensagens'); box.scrollTop = box.scrollHeight; }
};

// ---------- Figurinhas ----------
function desenharFigurinhas() {
  const g = $('#grade-figs');
  g.replaceChildren();
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'fig-item fig-add';
  add.innerHTML = '<span>＋</span><small>Adicionar</small>';
  add.onclick = () => $('#in-fig').click();
  g.append(add);
  for (const f of [...figurinhas].reverse()) {
    const item = document.createElement('div');
    item.className = 'fig-item';
    item.title = f.autor ? 'Adicionada por ' + f.autor : 'Figurinha do servidor';
    const img = document.createElement('img');
    img.src = f.url;
    img.alt = '';
    img.loading = 'lazy';
    item.append(img);
    item.onclick = () => enviarFigurinha(f.id);
    if (f.autor && f.autor === meuNome) {
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'fig-apagar';
      x.title = 'Apagar esta figurinha';
      x.textContent = '✕';
      x.onclick = (e) => {
        e.stopPropagation();
        if (confirm('Apagar esta figurinha para todo mundo?')) socket.emit('apagar-figurinha', f.id);
      };
      item.append(x);
    }
    g.append(item);
  }
}

function enviarFigurinha(id) {
  if (!socket || !socket.connected) return;
  socket.emit('mensagem', { canal: canalTexto, figurinha: id });
  $('#painel-figs').hidden = true;
  $('#in-msg').focus();
}

$('#bt-figurinhas').onclick = (e) => {
  e.stopPropagation();
  $('#painel-figs').hidden = !$('#painel-figs').hidden;
};
document.addEventListener('click', (e) => {
  if (!$('#painel-figs').hidden && !e.target.closest('#painel-figs') && e.target.id !== 'in-fig') $('#painel-figs').hidden = true;
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#painel-figs').hidden = true; });

$('#in-fig').onchange = async (e) => {
  const arq = e.target.files[0];
  e.target.value = '';
  if (!arq) return;
  try {
    let dados;
    if (arq.type === 'image/gif' && arq.size <= 2 * 1024 * 1024) {
      // GIF pequeno vai do jeito que está, para continuar animado
      dados = await new Promise((ok, erro) => {
        const r = new FileReader();
        r.onload = () => ok(r.result);
        r.onerror = erro;
        r.readAsDataURL(arq);
      });
    } else {
      const img = await createImageBitmap(arq);
      const escala = Math.min(1, 320 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * escala);
      c.height = Math.round(img.height * escala);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      dados = c.toDataURL('image/webp', 0.85);
      if (!dados.startsWith('data:image/webp')) dados = c.toDataURL('image/png');
    }
    socket.emit('nova-figurinha', dados);
    aviso('Figurinha adicionada!');
  } catch (err) {
    aviso('Não consegui abrir essa imagem.');
  }
};

$('#form-msg').addEventListener('submit', (e) => {
  e.preventDefault();
  const inp = $('#in-msg');
  const texto = inp.value.trim();
  if (!texto || !socket || !socket.connected) return;
  socket.emit('mensagem', { canal: canalTexto, texto });
  inp.value = '';
});

function formatarHora(ts) {
  const d = new Date(ts);
  const hoje = new Date().toDateString() === d.toDateString();
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return hoje ? 'hoje às ' + hora : d.toLocaleDateString('pt-BR') + ' ' + hora;
}

function cor(texto) {
  let h = 0;
  for (const ch of String(texto)) h = (h * 31 + ch.codePointAt(0)) % 360;
  return `hsl(${h}, 65%, 65%)`;
}

function textoSpan(texto, classe) {
  const s = document.createElement('span');
  s.textContent = texto;
  if (classe) s.className = classe;
  return s;
}

// ---------- Fotos de perfil ----------
function chaveAvatar(nome) {
  return [...new TextEncoder().encode(String(nome).toLowerCase())].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function urlAvatar(nome) {
  const k = chaveAvatar(nome);
  return avatares[k] ? `/avatares/${k}.jpg?v=${avatares[k]}` : null;
}
function preencherAvatar(el, nome) {
  const url = urlAvatar(nome);
  el.style.backgroundImage = url ? `url("${url}")` : '';
  el.style.backgroundColor = url ? '' : cor(nome).replace('65%)', '35%)');
  el.textContent = url ? '' : (String(nome).trim().charAt(0) || '?');
}
function elAvatar(nome, tamanho) {
  const el = document.createElement('span');
  el.className = 'av av-' + tamanho;
  preencherAvatar(el, nome);
  return el;
}

$('#bt-perfil').onclick = () => {
  preencherAvatar($('#perfil-preview'), meuNome);
  $('#perfil-nome').textContent = meuNome;
  $('#dlg-perfil').showModal();
};
$('#bt-escolher-foto').onclick = () => $('#in-foto').click();
$('#bt-remover-foto').onclick = () => socket && socket.emit('avatar', null);
$('#in-foto').onchange = async (e) => {
  const arq = e.target.files[0];
  e.target.value = '';
  if (!arq) return;
  try {
    const img = await createImageBitmap(arq);
    const lado = Math.min(img.width, img.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 192;
    canvas.getContext('2d').drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 192, 192);
    socket.emit('avatar', canvas.toDataURL('image/jpeg', 0.85));
    aviso('Foto de perfil atualizada!');
  } catch (err) {
    aviso('Não consegui abrir essa imagem. Tente uma foto .jpg ou .png.');
  }
};

// ---------- Renomear canais ----------
function renomearCanal(c) {
  const novo = prompt('Novo nome para "' + c.nome + '":', c.nome);
  if (novo && novo.trim() && novo.trim() !== c.nome) socket.emit('renomear-canal', { id: c.id, nome: novo.trim() });
}
function botaoLapis(c) {
  const b = document.createElement('button');
  b.className = 'lapis';
  b.type = 'button';
  b.title = 'Renomear';
  b.textContent = '✏️';
  b.onclick = (e) => { e.stopPropagation(); renomearCanal(c); };
  return b;
}
$('#bt-renomear-chat').onclick = () => {
  const c = info && info.canaisTexto.find((x) => x.id === canalTexto);
  if (c) renomearCanal(c);
};

// ---------- Sons de pum ----------
const somLigado = () => guardar.get('sons') !== 'nao';
$('#chk-sons').checked = somLigado();
$('#chk-sons').onchange = (e) => guardar.set('sons', e.target.checked ? 'sim' : 'nao');

// Se existir public/sons/entrada.mp3 ou saida.mp3, usa o arquivo; senão, faz o pum sintetizado.
const sonsPersonalizados = {};
for (const tipo of ['entrada', 'saida']) {
  fetch(`sons/${tipo}.mp3`, { method: 'HEAD' }).then((r) => (sonsPersonalizados[tipo] = r.ok)).catch(() => {});
}

function tocarPum(tipo) {
  if (!somLigado()) return;
  if (sonsPersonalizados[tipo]) {
    const a = new Audio(`sons/${tipo}.mp3`);
    a.volume = 0.8;
    a.play().catch(() => pumSintetizado(tipo));
  } else {
    pumSintetizado(tipo);
  }
}

function pumSintetizado(tipo, ctx = ctxAudio(), destino = null) {
  if (ctx.state === 'suspended' && !(ctx instanceof OfflineAudioContext)) ctx.resume();
  const entrada = tipo === 'entrada';
  const t0 = ctx.currentTime + 0.02;
  const dur = entrada ? 0.5 : 1.25;
  const sorte = () => 0.85 + Math.random() * 0.3;

  const saida = ctx.createGain();
  saida.gain.setValueAtTime(0.0001, t0);
  saida.gain.exponentialRampToValueAtTime(0.5, t0 + 0.025);
  saida.gain.setValueAtTime(0.5, t0 + dur * (entrada ? 0.55 : 0.75));
  saida.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  const filtro = ctx.createBiquadFilter();
  filtro.type = 'lowpass';
  filtro.Q.value = 7;
  filtro.frequency.setValueAtTime(entrada ? 500 : 1100, t0);
  filtro.frequency.linearRampToValueAtTime(entrada ? 1300 : 350, t0 + dur);

  // "Corpo" do pum: onda áspera com o tom subindo (entrada) ou murchando (saída)
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime((entrada ? 65 : 120) * sorte(), t0);
  osc.frequency.exponentialRampToValueAtTime((entrada ? 150 : 38) * sorte(), t0 + dur);

  // Tremidinha (a parte "prrrrr")
  const lfo = ctx.createOscillator();
  lfo.type = 'square';
  lfo.frequency.setValueAtTime((entrada ? 26 : 22) * sorte(), t0);
  lfo.frequency.linearRampToValueAtTime(entrada ? 38 : 11, t0 + dur);
  const lfoGanho = ctx.createGain();
  lfoGanho.gain.value = entrada ? 22 : 30;
  lfo.connect(lfoGanho).connect(osc.frequency);

  const bolha = ctx.createGain();
  bolha.gain.value = 0.55;
  const lfo2 = ctx.createOscillator();
  lfo2.frequency.value = (entrada ? 31 : 17) * sorte();
  const lfo2Ganho = ctx.createGain();
  lfo2Ganho.gain.value = 0.45;
  lfo2.connect(lfo2Ganho).connect(bolha.gain);

  // Ruído molhado
  const tamanho = Math.ceil(ctx.sampleRate * (dur + 0.1));
  const buf = ctx.createBuffer(1, tamanho, ctx.sampleRate);
  const dados = buf.getChannelData(0);
  for (let i = 0; i < tamanho; i++) dados[i] = Math.random() * 2 - 1;
  const ruido = ctx.createBufferSource();
  ruido.buffer = buf;
  const banda = ctx.createBiquadFilter();
  banda.type = 'bandpass';
  banda.frequency.value = 260;
  banda.Q.value = 1.2;
  const ruidoGanho = ctx.createGain();
  ruidoGanho.gain.value = entrada ? 0.35 : 0.5;
  ruido.connect(banda).connect(ruidoGanho).connect(bolha);

  osc.connect(bolha).connect(filtro).connect(saida).connect(destino || ctx.destination);
  for (const n of [osc, lfo, lfo2, ruido]) { n.start(t0); n.stop(t0 + dur + 0.05); }

  if (!entrada) {
    // o "pft" final da saída
    const o2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    o2.type = 'square';
    o2.frequency.setValueAtTime(90, t0 + dur + 0.12);
    o2.frequency.exponentialRampToValueAtTime(55, t0 + dur + 0.22);
    g2.gain.setValueAtTime(0.0001, t0 + dur + 0.12);
    g2.gain.exponentialRampToValueAtTime(0.5, t0 + dur + 0.13);
    g2.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.24);
    o2.connect(g2).connect(filtro);
    o2.start(t0 + dur + 0.12);
    o2.stop(t0 + dur + 0.26);
    saida.gain.setValueAtTime(0.0001, t0 + dur + 0.01);
    saida.gain.exponentialRampToValueAtTime(0.5, t0 + dur + 0.12);
    saida.gain.setValueAtTime(0.5, t0 + dur + 0.2);
    saida.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.3);
  }
}

function somDeQuemEntrouOuSaiu() {
  const ids = new Set(canalVoz ? usuarios.filter((u) => u.voz === canalVoz).map((u) => u.id) : []);
  if (canalVoz && membrosVozAntes.sala === canalVoz) {
    let entrou = false, saiu = false;
    for (const id of ids) if (id !== eu && !membrosVozAntes.ids.has(id)) entrou = true;
    for (const id of membrosVozAntes.ids) if (id !== eu && !ids.has(id)) saiu = true;
    if (entrou) tocarPum('entrada');
    if (saiu) tocarPum('saida');
  }
  membrosVozAntes = { sala: canalVoz, ids };
}

// ---------- Bolhas no fundo ----------
for (let i = 0; i < 16; i++) {
  const b = document.createElement('span');
  const tam = 8 + Math.random() * 38;
  b.style.width = b.style.height = tam + 'px';
  b.style.left = Math.random() * 100 + '%';
  b.style.animationDuration = 9 + Math.random() * 14 + 's';
  b.style.animationDelay = -Math.random() * 20 + 's';
  $('#bolhas').append(b);
}

// ---------- Bot de música ----------
let musica = null;          // estado vindo do servidor
let diferencaRelogio = 0;   // hora do servidor - hora deste computador
let yt = null;              // player do YouTube
let ytPronto = false;
let ytCarregadoId = null;   // item da fila carregado no player
let musicaAberta = guardar.get('musica-aberta') !== 'nao';

function acertarRelogio() {
  const t0 = Date.now();
  socket.timeout(5000).emit('hora', (err, horaServidor) => {
    if (err) return;
    const t1 = Date.now();
    diferencaRelogio = horaServidor - (t0 + t1) / 2;
  });
}
const agoraServidor = () => Date.now() + diferencaRelogio;

function volumeMusica() {
  const v = Number(guardar.get('musica-volume'));
  return Number.isFinite(v) && guardar.get('musica-volume') !== null ? v : 50;
}
const musicaMuda = () => guardar.get('musica-mudo') === 'sim';

window.onYouTubeIframeAPIReady = () => {
  yt = new YT.Player('yt-player', {
    width: '100%',
    height: '100%',
    playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0, modestbranding: 1, origin: location.origin },
    events: {
      onReady: () => { ytPronto = true; aplicarVolumeMusica(); sincronizarMusica(); },
      onStateChange: (ev) => {
        // avisa qual música ESTE player terminou (não a atual do servidor, que pode já ter mudado)
        if (ev.data === YT.PlayerState.ENDED && ytCarregadoId) {
          socket.emit('musica-terminou', { id: ytCarregadoId });
        }
        if (ev.data === YT.PlayerState.PLAYING) $('#bt-musica-ativar').hidden = true;
      },
      onError: () => {
        if (ytCarregadoId) socket.emit('musica-terminou', { id: ytCarregadoId, erro: true });
      },
    },
  });
};

function aplicarVolumeMusica() {
  $('#musica-volume').value = volumeMusica();
  $('#bt-musica-mudo').textContent = musicaMuda() || volumeMusica() === 0 ? '🔇' : '🔊';
  if (!ytPronto) return;
  yt.setVolume(volumeMusica());
  if (musicaMuda()) yt.mute(); else yt.unMute();
}

function posicaoMusica() {
  if (!musica || !musica.atual) return 0;
  return musica.tocando ? Math.max(0, (agoraServidor() - musica.inicio) / 1000) : musica.pausadoEm;
}

function sincronizarMusica() {
  const ativo = !!canalVoz;
  $('#painel-musica').hidden = !ativo;
  $('#musica-corpo').hidden = !musicaAberta;
  $('#musica-seta').textContent = musicaAberta ? '▾' : '▸';
  const atual = ativo && musica && musica.atual;
  $('#musica-vazio').hidden = !!atual;
  const tit = $('#musica-titulo');
  tit.replaceChildren();
  if (atual) tit.append(textoSpan(atual.titulo, 'nome'), textoSpan('colocada por ' + atual.quem, 'quem'));
  $('#bt-musica-play').textContent = atual && !musica.tocando ? '▶' : '⏸';
  $('#bt-musica-play').disabled = $('#bt-musica-pular').disabled = !atual;

  const fila = $('#musica-fila');
  fila.replaceChildren();
  for (const m of (ativo && musica ? musica.fila : [])) {
    const li = document.createElement('li');
    li.append(textoSpan(m.titulo, 'nome'));
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = '✕';
    x.title = 'Tirar da fila';
    x.onclick = () => socket.emit('musica-remover', m.id);
    li.append(x);
    fila.append(li);
  }

  if (!ytPronto) return;
  if (!atual) {
    if (ytCarregadoId) { yt.stopVideo(); ytCarregadoId = null; }
    $('#bt-musica-ativar').hidden = true;
    return;
  }
  const pos = posicaoMusica();
  if (ytCarregadoId !== atual.id) {
    ytCarregadoId = atual.id;
    if (musica.tocando) yt.loadVideoById({ videoId: atual.videoId, startSeconds: pos });
    else yt.cueVideoById({ videoId: atual.videoId, startSeconds: pos });
    aplicarVolumeMusica();
    if (musica.tocando) {
      // o navegador pode bloquear o som automático; mostra um botão se não começar
      setTimeout(() => {
        if (musica && musica.tocando && yt.getPlayerState() !== YT.PlayerState.PLAYING) $('#bt-musica-ativar').hidden = false;
      }, 3000);
    }
    return;
  }
  const estado = yt.getPlayerState();
  if (musica.tocando) {
    if (Math.abs(yt.getCurrentTime() - pos) > 2.5) yt.seekTo(pos, true);
    if (estado !== YT.PlayerState.PLAYING && estado !== YT.PlayerState.BUFFERING) yt.playVideo();
  } else {
    if (estado === YT.PlayerState.PLAYING || estado === YT.PlayerState.BUFFERING) yt.pauseVideo();
    if (Math.abs(yt.getCurrentTime() - pos) > 1) yt.seekTo(pos, true);
  }
}
// corrige pequenas diferenças de tempo de vez em quando
setInterval(() => { if (canalVoz && musica && musica.atual && musica.tocando) sincronizarMusica(); }, 4000);

$('#bt-musica-abrir').onclick = () => {
  musicaAberta = !musicaAberta;
  guardar.set('musica-aberta', musicaAberta ? 'sim' : 'nao');
  sincronizarMusica();
};
$('#form-musica').addEventListener('submit', (e) => {
  e.preventDefault();
  const link = $('#in-musica').value.trim();
  if (!link || !canalVoz) return;
  socket.emit('musica-adicionar', link);
  $('#in-musica').value = '';
});
$('#bt-musica-play').onclick = () => {
  if (!musica || !musica.atual) return;
  socket.emit(musica.tocando ? 'musica-pausar' : 'musica-continuar');
};
$('#bt-musica-pular').onclick = () => socket.emit('musica-pular');
$('#bt-musica-mudo').onclick = () => {
  guardar.set('musica-mudo', musicaMuda() ? 'nao' : 'sim');
  if (!musicaMuda() && volumeMusica() === 0) guardar.set('musica-volume', '30');
  aplicarVolumeMusica();
};
$('#musica-volume').oninput = (e) => {
  guardar.set('musica-volume', e.target.value);
  if (musicaMuda() && Number(e.target.value) > 0) guardar.set('musica-mudo', 'nao');
  aplicarVolumeMusica();
};
$('#bt-musica-ativar').onclick = () => {
  if (!ytPronto) return;
  yt.unMute();
  aplicarVolumeMusica();
  yt.seekTo(posicaoMusica(), true);
  yt.playVideo();
  $('#bt-musica-ativar').hidden = true;
};
aplicarVolumeMusica();

function aviso(texto) {
  const el = document.createElement('div');
  el.className = 'aviso';
  el.textContent = texto;
  $('#avisos').append(el);
  setTimeout(() => el.remove(), texto.startsWith('🔇') ? 12000 : 5000);
}

// ================= Voz, câmera e tela =================
function restricoesMic() {
  const id = guardar.get('mic');
  return {
    deviceId: id ? { ideal: id } : undefined,
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };
}
function restricoesCam() {
  const id = guardar.get('cam');
  return {
    deviceId: id ? { ideal: id } : undefined,
    width: { ideal: 1280 },
    height: { ideal: 720 },
    frameRate: { ideal: 30 },
  };
}

async function entrarVoz(id) {
  if (canalVoz === id) return;
  if (!temMidia) {
    aviso('Voz, câmera e tela só funcionam por um endereço https:// ou em localhost.');
    return;
  }
  if (canalVoz) sairVoz();
  canalVoz = id;
  atualizarPainel();
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: restricoesMic() });
    micStream.getAudioTracks().forEach((t) => (t.enabled = !mudo));
  } catch (e) {
    micStream = null;
    aviso('Não consegui usar o microfone, você vai entrar só ouvindo.');
  }
  if (canalVoz !== id) { // trocou de sala enquanto esperava
    micStream?.getTracks().forEach((t) => t.stop());
    micStream = null;
    return;
  }
  ctxAudio().resume?.();
  musica = null;
  socket.emit('entrar-voz', id);
  enviarEstado();
  sincronizarMusica();
  tocarPum('entrada');
  if (micStream) monitorarFala(eu, micStream);
  atualizarPainel();
  desenharCanais();
  desenharVideos();
}

function sairVoz(avisarServidor = true) {
  if (!canalVoz) return;
  if (avisarServidor && socket && socket.connected) socket.emit('sair-voz');
  if (avisarServidor) tocarPum('saida');
  for (const id of [...pares.keys()]) fecharPar(id);
  for (const s of [micStream, camStream, telaStream]) s?.getTracks().forEach((t) => t.stop());
  micStream = camStream = telaStream = null;
  canalVoz = null;
  musica = null;
  if (window.fecharJogoLocal) fecharJogoLocal();
  meuReels = false;
  reelsAtual = { dono: null };
  sincronizarMusica();
  pararAnalisadores();
  atualizarPainel();
  desenharCanais();
  desenharVideos();
}

function enviarEstado() {
  if (!canalVoz || !socket) return;
  socket.emit('estado', {
    mudo,
    camId: camStream ? camStream.id : null,
    telaId: telaStream ? telaStream.id : null,
  });
}

function alternarMic() {
  mudo = !mudo;
  micStream?.getAudioTracks().forEach((t) => (t.enabled = !mudo));
  enviarEstado();
  atualizarPainel();
}

async function alternarCam() {
  if (camStream) {
    camStream.getTracks().forEach((t) => { pararDeEnviar(t); t.stop(); });
    camStream = null;
  } else {
    let s;
    try {
      s = await navigator.mediaDevices.getUserMedia({ video: restricoesCam() });
    } catch (e) {
      aviso('Não consegui ligar a câmera (' + e.name + ').');
      return;
    }
    if (!canalVoz) { s.getTracks().forEach((t) => t.stop()); return; }
    camStream = s;
    camStream.getTracks().forEach((t) => enviarParaTodos(t, camStream));
  }
  enviarEstado();
  atualizarPainel();
  desenharVideos();
}

async function alternarTela() {
  if (telaStream) return pararTela();
  if (!temTela) {
    aviso('Este navegador não consegue compartilhar a tela. Use Chrome, Edge ou Firefox no computador.');
    return;
  }
  let s;
  try {
    s = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30, max: 60 }, height: { ideal: 1080 } },
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, restrictOwnAudio: true },
      systemAudio: 'include',
    });
  } catch (e) {
    if (e.name !== 'NotAllowedError') aviso('Não consegui compartilhar a tela (' + e.name + ').');
    return;
  }
  if (!canalVoz) { s.getTracks().forEach((t) => t.stop()); return; }
  telaStream = s;
  const video = telaStream.getVideoTracks()[0];
  if (!telaStream.getAudioTracks().length) avisarSemSom(video);
  if (video) {
    video.contentHint = 'motion'; // prioriza fluidez (jogos)
    video.addEventListener('ended', pararTela); // botão "parar" do navegador
  }
  telaStream.getTracks().forEach((t) => enviarParaTodos(t, telaStream));
  enviarEstado();
  atualizarPainel();
  desenharVideos();
}

// Explica por que a tela foi compartilhada sem som e o que escolher da próxima vez
function avisarSemSom(video) {
  const tipo = video && video.getSettings ? video.getSettings().displaySurface : '';
  if (tipo === 'window') {
    aviso('🔇 Janela não manda som. Para ter som: pare e compartilhe a TELA INTEIRA marcando "Compartilhar áudio do sistema".');
  } else if (tipo === 'browser') {
    aviso('🔇 Sem som: pare e compartilhe de novo marcando "Compartilhar áudio da guia".');
  } else {
    aviso('🔇 Sem som: pare e compartilhe de novo marcando a opção de compartilhar áudio.');
  }
}

function pararTela() {
  if (!telaStream) return;
  telaStream.getTracks().forEach((t) => { pararDeEnviar(t); t.stop(); });
  telaStream = null;
  if (meuReels) {
    meuReels = false;
    if (socket && socket.connected) socket.emit('reels-parar');
  }
  enviarEstado();
  atualizarPainel();
  desenharVideos();
}

function atualizarPainel() {
  aplicarRecolher();
  $('#painel-voz').hidden = !canalVoz;
  if (!canalVoz || !info) return;
  $('#voz-nome').textContent = info.canaisVoz.find((c) => c.id === canalVoz)?.nome || '';
  const mic = $('#bt-mic');
  mic.textContent = mudo ? '🔇' : '🎤';
  mic.className = mudo ? 'desligado' : '';
  $('#bt-cam').className = camStream ? 'ligado' : '';
  $('#bt-tela').className = (telaStream && !meuReels ? 'ligado' : '') + (temTela ? '' : ' sem-suporte');
  const btReels = $('#bt-reels');
  const outroNoReels = reelsAtual.dono && reelsAtual.dono !== eu;
  btReels.className = (meuReels ? 'ligado' : '') + (temTela ? '' : ' sem-suporte');
  btReels.disabled = !!outroNoReels;
  btReels.title = outroNoReels ? `${reelsAtual.nome} está no Modo Reels` : meuReels ? 'Sair do Modo Reels' : 'Modo Reels (Instagram / TikTok)';
  const faixa = $('#faixa-reels');
  faixa.hidden = !reelsAtual.dono;
  if (reelsAtual.dono) {
    $('#faixa-reels-texto').textContent = reelsAtual.dono === eu
      ? `📱 Você está transmitindo o ${reelsAtual.plataforma} para a sala`
      : `📱 ${reelsAtual.nome} está no Modo Reels (${reelsAtual.plataforma})`;
    $('#bt-reels-sair').hidden = reelsAtual.dono !== eu;
  }
}

$('#bt-mic').onclick = alternarMic;
$('#bt-cam').onclick = alternarCam;
$('#bt-tela').onclick = () => { if (meuReels) return aviso('Saia do Modo Reels antes de compartilhar a tela.'); alternarTela(); };

// ---------- Modo Reels ----------
const URL_REELS = { instagram: 'https://www.instagram.com/reels/', tiktok: 'https://www.tiktok.com/foryou' };

$('#bt-reels').onclick = () => {
  if (meuReels) return pararTela();
  if (!temTela) return aviso('O Modo Reels só funciona no Chrome ou Edge do computador.');
  if (reelsAtual.dono && reelsAtual.dono !== eu) return aviso(`${reelsAtual.nome} já está no Modo Reels.`);
  plataformaEscolhida = null;
  document.querySelectorAll('.opcao-reels').forEach((b) => b.classList.remove('escolhida'));
  $('#bt-reels-comecar').disabled = true;
  document.querySelectorAll('.nome-plat').forEach((e) => (e.textContent = 'app'));
  $('#dlg-reels').showModal();
};
document.querySelectorAll('.opcao-reels').forEach((b) => {
  b.onclick = () => {
    plataformaEscolhida = b.dataset.plat;
    document.querySelectorAll('.opcao-reels').forEach((x) => x.classList.toggle('escolhida', x === b));
    document.querySelectorAll('.nome-plat').forEach((e) => (e.textContent = plataformaEscolhida === 'tiktok' ? 'TikTok' : 'Instagram'));
    $('#bt-reels-comecar').disabled = false;
    window.open(URL_REELS[plataformaEscolhida], '_blank');
  };
});

$('#bt-reels-comecar').onclick = async () => {
  if (!plataformaEscolhida || !canalVoz) return;
  let s;
  try {
    s = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: 'browser', frameRate: { ideal: 30, max: 60 }, height: { ideal: 1080 } },
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false },
      preferCurrentTab: false,
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
      systemAudio: 'exclude',
    });
  } catch (e) {
    if (e.name !== 'NotAllowedError') aviso('Não consegui começar a transmissão (' + e.name + ').');
    return;
  }
  // garante a vaga (só uma pessoa por sala)
  const resposta = await new Promise((ok) =>
    socket.timeout(5000).emit('reels-iniciar', plataformaEscolhida, (err, r) => ok(err ? { ok: false, motivo: 'O servidor não respondeu.' } : r)));
  if (!resposta.ok || !canalVoz) {
    s.getTracks().forEach((t) => t.stop());
    aviso(resposta.motivo || 'Não deu para entrar no Modo Reels.');
    return;
  }
  if (!s.getAudioTracks().length) avisarSemSom(s.getVideoTracks()[0]);
  $('#dlg-reels').close();
  if (telaStream) pararTela();
  meuReels = true;
  telaStream = s;
  const video = telaStream.getVideoTracks()[0];
  if (video) {
    video.contentHint = 'motion';
    video.addEventListener('ended', pararTela);
  }
  telaStream.getTracks().forEach((t) => enviarParaTodos(t, telaStream));
  enviarEstado();
  atualizarPainel();
  desenharVideos();
};
$('#bt-reels-sair').onclick = () => pararTela();

// o servidor tirou a minha vaga (ex.: reconexão): para a transmissão
function encerrarReelsLocal() {
  if (!meuReels) return;
  meuReels = false;
  if (telaStream) {
    telaStream.getTracks().forEach((t) => { pararDeEnviar(t); t.stop(); });
    telaStream = null;
    enviarEstado();
  }
}
$('#bt-sair').onclick = () => sairVoz();

// ================= Conexões WebRTC (uma por amigo) =================
function criarPar(id) {
  if (pares.has(id)) return pares.get(id);
  const pc = new RTCPeerConnection({ iceServers });
  const par = { id, pc, polite: eu < id, fazendoOferta: false, ignorarOferta: false, envios: new Map(), streams: new Map() };
  pares.set(id, par);

  pc.onicecandidate = ({ candidate }) => {
    if (candidate) socket.emit('sinal', { para: id, dados: { candidate } });
  };
  pc.onnegotiationneeded = async () => {
    try {
      par.fazendoOferta = true;
      await pc.setLocalDescription();
      socket.emit('sinal', { para: id, dados: { description: pc.localDescription } });
    } catch (e) {
      console.error(e);
    } finally {
      par.fazendoOferta = false;
    }
  };
  pc.ontrack = ({ track, streams }) => {
    const s = streams[0] || new MediaStream([track]);
    par.streams.set(s.id, s);
    s.onremovetrack = () => {
      if (!s.getTracks().length) par.streams.delete(s.id);
      desenharVideos();
    };
    track.onunmute = desenharVideos;
    desenharVideos();
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed') {
      pc.restartIce();
      const u = usuarios.find((x) => x.id === id);
      aviso(`Não consegui conectar direto com ${u ? u.nome : 'um amigo'}. Veja "TURN" no LEIA-ME.`);
    }
  };

  if (micStream) micStream.getTracks().forEach((t) => enviarTrack(par, t, micStream));
  else pc.addTransceiver('audio', { direction: 'recvonly' });
  if (camStream) camStream.getTracks().forEach((t) => enviarTrack(par, t, camStream));
  if (telaStream) telaStream.getTracks().forEach((t) => enviarTrack(par, t, telaStream));
  return par;
}

async function receberSinal({ de, dados }) {
  if (!canalVoz) return;
  const par = pares.get(de) || criarPar(de);
  const { pc } = par;
  try {
    if (dados.description) {
      const d = dados.description;
      const colisao = d.type === 'offer' && (par.fazendoOferta || pc.signalingState !== 'stable');
      par.ignorarOferta = !par.polite && colisao;
      if (par.ignorarOferta) return;
      await pc.setRemoteDescription(d);
      if (d.type === 'offer') {
        await pc.setLocalDescription();
        socket.emit('sinal', { para: de, dados: { description: pc.localDescription } });
      }
    } else if (dados.candidate) {
      try {
        await pc.addIceCandidate(dados.candidate);
      } catch (e) {
        if (!par.ignorarOferta) throw e;
      }
    }
  } catch (e) {
    console.error('Erro de sinalização', e);
  }
}

function enviarTrack(par, track, stream) {
  par.envios.set(track, par.pc.addTrack(track, stream));
}
function enviarParaTodos(track, stream) {
  for (const par of pares.values()) enviarTrack(par, track, stream);
}
function pararDeEnviar(track) {
  for (const par of pares.values()) {
    const sender = par.envios.get(track);
    if (sender) {
      try { par.pc.removeTrack(sender); } catch { /* conexão já fechada */ }
      par.envios.delete(track);
    }
  }
}
function trocarTrack(stream, velho, novo) {
  for (const par of pares.values()) {
    const sender = par.envios.get(velho);
    if (sender) {
      sender.replaceTrack(novo);
      par.envios.delete(velho);
      par.envios.set(novo, sender);
    }
  }
  stream.removeTrack(velho);
  stream.addTrack(novo);
  velho.stop();
}

function fecharPar(id) {
  const par = pares.get(id);
  if (!par) return;
  par.pc.close();
  pares.delete(id);
  for (const [sid, a] of analisadores) {
    if (a.idUsuario === id) { try { a.src.disconnect(); } catch { /* ok */ } analisadores.delete(sid); }
  }
  desenharVideos();
}

// ================= Desenho dos vídeos =================
const tiles = new Map(); // chave -> elemento

function obter(chave, criar) {
  let el = tiles.get(chave);
  if (!el) { el = criar(); tiles.set(chave, el); }
  return el;
}

function novoTile(tipo) {
  const d = document.createElement('div');
  d.className = 'tile ' + tipo;
  d.innerHTML = '<video autoplay playsinline></video><div class="avatar"></div><div class="rotulo"></div><div class="carregando" hidden>Conectando…</div>';
  const v = d.querySelector('video');
  if (tipo === 'tela') {
    // volume da transmissão: vale só para quem está assistindo
    const vol = document.createElement('div');
    vol.className = 'vol-tela';
    vol.hidden = true;
    vol.innerHTML = '<button type="button" title="Silenciar a transmissão só para você">🔊</button><input type="range" min="0" max="100" title="Volume da transmissão (só para você)">';
    vol.addEventListener('dblclick', (ev) => ev.stopPropagation());
    vol.addEventListener('click', (ev) => ev.stopPropagation());
    vol.querySelector('button').onclick = () => {
      const k = 'vol-tela-mudo:' + d.dataset.nome;
      guardar.set(k, guardar.get(k) === 'sim' ? 'nao' : 'sim');
      aplicarVolumeTela(d);
    };
    vol.querySelector('input').oninput = (ev) => {
      guardar.set('vol-tela:' + d.dataset.nome, ev.target.value);
      if (Number(ev.target.value) > 0) guardar.set('vol-tela-mudo:' + d.dataset.nome, 'nao');
      aplicarVolumeTela(d);
    };
    d.append(vol);
  }
  d.addEventListener('dblclick', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else d.requestFullscreen?.();
  });
  d.addEventListener('click', () => v.paused && v.srcObject && v.play().catch(() => {}));
  $('#grade').append(d);
  return d;
}

function aplicarVolumeTela(t) {
  const v = t.querySelector('video');
  const nome = t.dataset.nome;
  const salvo = guardar.get('vol-tela:' + nome);
  const volume = salvo === null ? 100 : Number(salvo);
  const mudo = guardar.get('vol-tela-mudo:' + nome) === 'sim' || volume === 0;
  v.volume = Math.max(0, Math.min(1, volume / 100));
  v.muted = mudo;
  const caixa = t.querySelector('.vol-tela');
  caixa.querySelector('input').value = volume;
  caixa.querySelector('button').textContent = mudo ? '🔇' : volume < 40 ? '🔉' : '🔊';
}

function atualizarTile(t, o) {
  const v = t.querySelector('video');
  const temVideo = !!(o.stream && o.stream.getVideoTracks().length);
  const alvo = temVideo ? o.stream : null;
  t.dataset.nome = o.nome;
  const caixaVol = t.querySelector('.vol-tela');
  if (caixaVol) {
    const temSom = !o.mutar && !!(o.stream && o.stream.getAudioTracks().length);
    caixaVol.hidden = !temSom;
    if (temSom) aplicarVolumeTela(t);
    else v.muted = true;
  } else {
    v.muted = !!o.mutar;
  }
  if (v.srcObject !== alvo) {
    v.srcObject = alvo;
    if (alvo) v.play().catch(() => {});
  }
  v.classList.toggle('espelho', !!o.espelhar);
  t.classList.toggle('com-video', temVideo);
  preencherAvatar(t.querySelector('.avatar'), o.nome || '?');
  t.querySelector('.rotulo').textContent = (o.mudo ? '🔇 ' : '') + o.rotulo;
  t.querySelector('.carregando').hidden = !o.carregando;
  t.style.order = o.ordem;
}

function desenharVideos() {
  $('#area-video').hidden = !canalVoz;
  const desejados = new Set();

  if (canalVoz) {
    const naSala = usuarios.filter((u) => u.voz === canalVoz);
    if (!naSala.some((u) => u.id === eu)) naSala.unshift({ id: eu, nome: meuNome, mudo });
    for (const u of naSala) {
      const souEu = u.id === eu;
      const par = pares.get(u.id);

      const telaId = souEu ? telaStream?.id : u.telaId;
      if (telaId) {
        const s = souEu ? telaStream : par?.streams.get(telaId);
        const chave = 's:' + u.id;
        desejados.add(chave);
        const eReels = reelsAtual.dono === u.id;
        const tileTela = obter(chave, () => novoTile('tela'));
        tileTela.classList.toggle('reels', eReels);
        atualizarTile(tileTela, {
          nome: u.nome,
          rotulo: eReels ? `📱 ${u.nome} — ${reelsAtual.plataforma}` : u.nome + ' — tela',
          stream: s, mutar: souEu, carregando: !s, ordem: 0,
        });
      }

      const cam = souEu ? camStream : (u.camId ? par?.streams.get(u.camId) : null);
      const chave = 'u:' + u.id;
      desejados.add(chave);
      atualizarTile(obter(chave, () => novoTile('pessoa')), {
        nome: u.nome, rotulo: u.nome + (souEu ? ' (você)' : ''), stream: cam, mutar: true,
        espelhar: souEu, mudo: souEu ? mudo : u.mudo, ordem: 1,
      });
    }

    // Som dos amigos (o som da tela compartilhada toca pelo próprio vídeo)
    for (const par of pares.values()) {
      const u = usuarios.find((x) => x.id === par.id);
      for (const s of par.streams.values()) {
        if (u && s.id === u.telaId) continue;
        if (!s.getAudioTracks().length) continue;
        const chave = 'a:' + s.id;
        desejados.add(chave);
        const a = obter(chave, () => {
          const el = document.createElement('audio');
          el.autoplay = true;
          $('#audios').append(el);
          return el;
        });
        if (a.srcObject !== s) { a.srcObject = s; a.play().catch(() => {}); }
        monitorarFala(par.id, s);
      }
    }
  }

  $('#grade').classList.toggle('com-tela', [...desejados].some((k) => k.startsWith('s:')));

  for (const [chave, el] of tiles) {
    if (desejados.has(chave)) continue;
    const midia = el.tagName === 'AUDIO' ? el : el.querySelector('video');
    if (midia) midia.srcObject = null;
    el.remove();
    tiles.delete(chave);
  }
}

// ================= Indicador de quem está falando =================
let _ctx = null;
const analisadores = new Map(); // streamId -> { an, src, idUsuario, dados, ultimo }
function ctxAudio() {
  if (!_ctx) _ctx = new (window.AudioContext || window.webkitAudioContext)();
  return _ctx;
}
function monitorarFala(idUsuario, stream) {
  if (!stream || !stream.getAudioTracks().length || analisadores.has(stream.id)) return;
  try {
    const ctx = ctxAudio();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    analisadores.set(stream.id, { an, src, idUsuario, dados: new Uint8Array(an.fftSize), ultimo: 0 });
    if (analisadores.size === 1) requestAnimationFrame(loopFala);
  } catch (e) {
    console.warn('Sem indicador de fala:', e);
  }
}
function loopFala() {
  if (!analisadores.size) return;
  const agora = performance.now();
  const falando = new Set();
  for (const a of analisadores.values()) {
    a.an.getByteTimeDomainData(a.dados);
    let max = 0;
    for (const x of a.dados) { const d = Math.abs(x - 128); if (d > max) max = d; }
    if (max > 10) a.ultimo = agora;
    if (agora - a.ultimo < 300) falando.add(a.idUsuario);
  }
  for (const [chave, el] of tiles) {
    if (chave.startsWith('u:')) el.classList.toggle('falando', falando.has(chave.slice(2)));
  }
  requestAnimationFrame(loopFala);
}
function pararAnalisadores() {
  for (const a of analisadores.values()) { try { a.src.disconnect(); } catch { /* ok */ } }
  analisadores.clear();
}

// ================= Escolher microfone e câmera =================
async function preencherDispositivos() {
  if (!temMidia) return;
  const lista = await navigator.mediaDevices.enumerateDevices();
  const preencher = (sel, tipo, chave, rotulo) => {
    sel.replaceChildren();
    const itens = lista.filter((d) => d.kind === tipo);
    itens.forEach((d, i) => {
      const o = document.createElement('option');
      o.value = d.deviceId;
      o.textContent = d.label || `${rotulo} ${i + 1}`;
      sel.append(o);
    });
    const salvo = guardar.get(chave);
    if (salvo && itens.some((d) => d.deviceId === salvo)) sel.value = salvo;
  };
  preencher($('#sel-mic'), 'audioinput', 'mic', 'Microfone');
  preencher($('#sel-cam'), 'videoinput', 'cam', 'Câmera');
}

$('#bt-config').onclick = async () => {
  await preencherDispositivos();
  $('#dlg-config').showModal();
};

$('#sel-mic').onchange = async (e) => {
  guardar.set('mic', e.target.value);
  if (!micStream) return;
  try {
    const novo = (await navigator.mediaDevices.getUserMedia({ audio: restricoesMic() })).getAudioTracks()[0];
    novo.enabled = !mudo;
    const sid = micStream.id;
    trocarTrack(micStream, micStream.getAudioTracks()[0], novo);
    const a = analisadores.get(sid);
    if (a) { try { a.src.disconnect(); } catch { /* ok */ } analisadores.delete(sid); }
    monitorarFala(eu, micStream);
  } catch (err) {
    aviso('Não consegui trocar o microfone.');
  }
};

$('#sel-cam').onchange = async (e) => {
  guardar.set('cam', e.target.value);
  if (!camStream) return;
  try {
    const novo = (await navigator.mediaDevices.getUserMedia({ video: restricoesCam() })).getVideoTracks()[0];
    trocarTrack(camStream, camStream.getVideoTracks()[0], novo);
    desenharVideos();
  } catch (err) {
    aviso('Não consegui trocar a câmera.');
  }
};

if (!temTela) $('#bt-tela').classList.add('sem-suporte');
