'use strict';
// Distopia Bolastica — servidor. Guarda as mensagens, mostra quem está online e
// faz a "ponte" para que os navegadores se conectem direto entre si
// (voz, câmera e tela vão de pessoa para pessoa via WebRTC).

const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Server } = require('socket.io');

const PASTA = __dirname;
const ARQ_CONFIG = path.join(PASTA, 'configuracao.json');
const PASTA_DADOS = path.join(PASTA, 'dados');
const ARQ_MSGS = path.join(PASTA_DADOS, 'mensagens.json');
const ARQ_NOMES = path.join(PASTA_DADOS, 'nomes-das-salas.json');
const PASTA_AVATARES = path.join(PASTA_DADOS, 'avatares');
const ARQ_AVATARES = path.join(PASTA_DADOS, 'avatares.json');
const PASTA_FIGURINHAS = path.join(PASTA_DADOS, 'figurinhas');
const ARQ_FIGURINHAS = path.join(PASTA_DADOS, 'figurinhas.json');
const PASTA_FIXAS = path.join(PASTA, 'public', 'figurinhas-fixas');
const PASTA_IMAGENS = path.join(PASTA_DADOS, 'imagens');
const ARQ_ESTAT = path.join(PASTA_DADOS, 'estatisticas.json');
const SONS_SOUNDBOARD = ['buzina', 'badumtss', 'fracasso', 'plateia', 'pum', 'grilo', 'sirene', 'drama', 'boing', 'risada'];

// Aviso que aparece no canto da tela: texto + nome do ícone
const av = (texto, icone) => ({ texto, icone });

// ---------- Configuração ----------
// Quem baixar do GitHub não recebe o configuracao.json (ele tem a senha);
// na primeira vez, cria um a partir do exemplo.
const ARQ_EXEMPLO = path.join(PASTA, 'configuracao.exemplo.json');
if (!fs.existsSync(ARQ_CONFIG) && fs.existsSync(ARQ_EXEMPLO)) {
  try {
    fs.copyFileSync(ARQ_EXEMPLO, ARQ_CONFIG);
    console.log('Criei o configuracao.json. Abra ele e troque a senha!');
  } catch (e) { /* segue com os padrões */ }
}

function lerConfig() {
  let c = {};
  try {
    c = JSON.parse(fs.readFileSync(ARQ_CONFIG, 'utf8'));
  } catch (e) {
    console.warn('Não consegui ler configuracao.json (' + e.message + '). Usando valores padrão.');
  }
  const lista = (v, padrao) =>
    Array.isArray(v) && v.length ? v.map((s) => String(s).trim()).filter(Boolean) : padrao;
  let turn = null;
  if (process.env.TURN_URL) {
    turn = { urls: process.env.TURN_URL, username: process.env.TURN_USUARIO, credential: process.env.TURN_SENHA };
  } else if (c.turn && c.turn.urls) {
    turn = { urls: c.turn.urls, username: c.turn.username, credential: c.turn.credential };
  }
  return {
    nome: process.env.NOME_SERVIDOR || c.nomeDoServidor || 'Distopia Bolastica',
    senha: String(process.env.SENHA || c.senha || 'troque-esta-senha'),
    porta: Number(process.env.PORT || c.porta || 3000),
    canaisTexto: lista(c.canaisDeTexto, ['geral', 'jogos']),
    canaisVoz: lista(c.canaisDeVoz, ['Sala 1', 'Sala 2']),
    maxHistorico: Number(c.mensagensGuardadasPorCanal || 300),
    turn,
  };
}

const cfg = lerConfig();
// ---------- Arquivos JSON da pasta "dados" ----------
function lerJson(arq, padrao) {
  try { return JSON.parse(fs.readFileSync(arq, 'utf8')); } catch { return padrao; }
}
const timersSalvar = {};
function salvarJson(arq, obj) {
  clearTimeout(timersSalvar[arq]);
  timersSalvar[arq] = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(arq), { recursive: true });
      fs.writeFileSync(arq, JSON.stringify(obj));
    } catch (e) {
      console.error('Erro ao salvar ' + path.basename(arq) + ':', e.message);
    }
  }, 500);
}

// ---------- Canais (com nomes que podem ser trocados pelo app) ----------
// O id fica fixo (vem do configuracao.json); o nome mostrado pode ser renomeado.
const nomesNovos = lerJson(ARQ_NOMES, {});
const canaisTexto = cfg.canaisTexto.map((nome) => ({ id: 'texto:' + nome, nome }));
const canaisVoz = cfg.canaisVoz.map((nome) => ({ id: 'voz:' + nome, nome }));
const comNome = (c) => ({ id: c.id, nome: nomesNovos[c.id] || c.nome });
const listaCanais = () => ({ canaisTexto: canaisTexto.map(comNome), canaisVoz: canaisVoz.map(comNome) });

// ---------- Fotos de perfil ----------
// Guardadas em dados/avatares/<apelido em hexadecimal>.jpg
const avatares = lerJson(ARQ_AVATARES, {}); // chave -> versão
// ---------- Figurinhas ----------
// "Fixas": imagens colocadas na pasta public/figurinhas-fixas (ninguém apaga pelo app).
// Enviadas pelo chat: ficam em dados/figurinhas e só quem enviou pode apagar.
const figurinhasEnviadas = lerJson(ARQ_FIGURINHAS, []); // [{ id, ext, autor, ts }]
const EXTENSOES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
function listaFigurinhas() {
  let fixas = [];
  try {
    fixas = fs.readdirSync(PASTA_FIXAS)
      .filter((f) => /\.(jpe?g|png|gif|webp)$/i.test(f))
      .sort()
      .map((f) => ({ id: 'fixa:' + f, url: '/figurinhas-fixas/' + encodeURIComponent(f), autor: null }));
  } catch { /* pasta não existe */ }
  const enviadas = figurinhasEnviadas.map((f) => ({ id: f.id, url: `/figurinhas/${f.id}.${f.ext}`, autor: f.autor }));
  return [...fixas, ...enviadas];
}
function confereImagem(buf, ext) {
  if (ext === 'jpg') return buf[0] === 0xff && buf[1] === 0xd8;
  if (ext === 'png') return buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG';
  if (ext === 'gif') return buf.toString('ascii', 0, 3) === 'GIF';
  if (ext === 'webp') return buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  return false;
}

// ---------- Bot de música (YouTube sincronizado, uma fila por sala de voz) ----------
const musicas = new Map(); // canal -> { atual, fila, tocando, inicio, pausadoEm }
const estadoMusica = (canal) => {
  if (!musicas.has(canal)) musicas.set(canal, { atual: null, fila: [], tocando: false, inicio: 0, pausadoEm: 0 });
  return musicas.get(canal);
};
function idDoYoutube(link) {
  const t = String(link || '').trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  try {
    const u = new URL(t);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') return u.pathname.slice(1, 12);
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (u.searchParams.get('v')) return u.searchParams.get('v').slice(0, 11);
      const m = /^\/(?:shorts|embed|live|v)\/([\w-]{11})/.exec(u.pathname);
      if (m) return m[1];
    }
  } catch { /* não é link */ }
  return null;
}
async function tituloDoYoutube(videoId) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${videoId}`,
      { signal: AbortSignal.timeout(5000) });
    if (r.ok) return String((await r.json()).title || '').slice(0, 150);
  } catch { /* sem internet ou vídeo privado */ }
  return 'Vídeo do YouTube';
}
function tocarItem(canal, item) {
  const e = estadoMusica(canal);
  e.atual = item;
  e.tocando = !!item;
  e.inicio = Date.now();
  e.pausadoEm = 0;
}
function avancarMusica(canal) {
  const e = estadoMusica(canal);
  tocarItem(canal, e.fila.shift() || null);
}
// ---------- Modo Reels (uma pessoa por sala de voz) ----------
const reels = new Map(); // canal -> { dono, nome, plataforma }
const enviarReels = (canal) => io.to(canal).emit('reels', { canal, ...(reels.get(canal) || { dono: null }) });

const enviarMusica = (canal) => io.to(canal).emit('musica', { canal, ...estadoMusica(canal) });

const chaveAvatar = (nome) => Buffer.from(String(nome).toLowerCase(), 'utf8').toString('hex');
const iceServers = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];
if (cfg.turn) iceServers.push(cfg.turn);

// ---------- Histórico de mensagens ----------
let historico = {};
try {
  historico = JSON.parse(fs.readFileSync(ARQ_MSGS, 'utf8'));
} catch (e) {
  historico = {};
}
for (const c of canaisTexto) if (!Array.isArray(historico[c.id])) historico[c.id] = [];

const salvarHistorico = () => salvarJson(ARQ_MSGS, historico);

function historicoAtual() {
  const h = {};
  for (const c of canaisTexto) h[c.id] = historico[c.id];
  return h;
}

// ---------- Servidor web ----------
const app = express();
app.disable('x-powered-by');
app.use(express.static(path.join(PASTA, 'public')));
app.use('/avatares', express.static(PASTA_AVATARES, { maxAge: '365d' }));
app.use('/figurinhas', express.static(PASTA_FIGURINHAS, { maxAge: '365d' }));
app.use('/imagens', express.static(PASTA_IMAGENS, { maxAge: '365d' }));
const servidor = http.createServer(app);
const io = new Server(servidor, { maxHttpBufferSize: 4e6 });

// ---------- Senha ----------
function senhaConfere(s) {
  const a = Buffer.from(String(s || ''));
  const b = Buffer.from(cfg.senha);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const falhas = new Map(); // ip -> { n, ate }

io.use((socket, next) => {
  const h = socket.handshake.headers;
  const ip =
    h['cf-connecting-ip'] ||
    (h['x-forwarded-for'] ? String(h['x-forwarded-for']).split(',')[0].trim() : '') ||
    socket.handshake.address;
  const f = falhas.get(ip);
  if (f && f.ate > Date.now()) return next(new Error('muitas-tentativas'));

  const { senha, nome } = socket.handshake.auth || {};
  if (!senhaConfere(senha)) {
    const n = (f ? f.n : 0) + 1;
    falhas.set(ip, { n, ate: n >= 5 ? Date.now() + 5 * 60 * 1000 : 0 });
    return next(new Error('senha-errada'));
  }
  falhas.delete(ip);
  const apelido = String(nome || '').trim().slice(0, 32);
  if (!apelido) return next(new Error('nome-vazio'));
  socket.data.nome = apelido;
  next();
});

// ---------- Pessoas online ----------
const usuarios = new Map(); // socket.id -> dados públicos
const enviarUsuarios = () => io.emit('usuarios', [...usuarios.values()]);

// ---------- Estatísticas: horas em call, jogando e online ----------
const estat = lerJson(ARQ_ESTAT, {}); // chave do apelido -> registro
function registro(nome) {
  const k = chaveAvatar(nome);
  if (!estat[k]) estat[k] = { nome, call: 0, jogando: 0, online: 0, mensagens: 0, vitorias: {}, desde: Date.now(), ultimo: Date.now() };
  estat[k].nome = nome;
  if (!estat[k].vitorias) estat[k].vitorias = {};
  return estat[k];
}
const jogos = require('./jogos')(io, usuarios, {
  vitoria(id, tipo) {
    const u = usuarios.get(id);
    if (!u) return;
    const r = registro(u.nome);
    r.vitorias[tipo] = (r.vitorias[tipo] || 0) + 1;
    salvarJson(ARQ_ESTAT, estat);
  },
});
let ultimoTick = Date.now();
setInterval(() => {
  const agora = Date.now();
  const dt = Math.min(60, (agora - ultimoTick) / 1000);
  ultimoTick = agora;
  const vistos = new Set();
  for (const u of usuarios.values()) {
    const k = chaveAvatar(u.nome);
    if (vistos.has(k)) continue; // a mesma pessoa em duas abas conta uma vez só
    vistos.add(k);
    const r = registro(u.nome);
    r.online += dt;
    r.ultimo = agora;
    if (u.voz) r.call += dt;
    if (u.voz && jogos.estaJogando(u.id)) r.jogando += dt;
  }
  if (vistos.size) salvarJson(ARQ_ESTAT, estat);
}, 10000);

io.on('connection', (socket) => {
  const eu = { id: socket.id, nome: socket.data.nome, voz: null, mudo: false, surdo: false, camId: null, telaId: null };
  const envios = []; // horários das últimas mensagens (anti-spam)
  let ultimoDigitando = 0;
  let ultimoSom = 0;
  usuarios.set(socket.id, eu);
  console.log(`+ ${eu.nome} entrou`);

  jogos.conectar(socket, eu);

  socket.emit('inicio', {
    nome: cfg.nome,
    eu: socket.id,
    ...listaCanais(),
    historico: historicoAtual(),
    avatares,
    figurinhas: listaFigurinhas(),
    iceServers,
  });
  enviarUsuarios();

  const acharCanal = (canal) => historico[canal] && canaisTexto.some((c) => c.id === canal);

  socket.on('mensagem', (dados) => {
    const { canal, texto, figurinha, imagem, resposta } = dados || {};
    if (!acharCanal(canal)) return;
    const agora = Date.now();
    while (envios.length && agora - envios[0] > 5000) envios.shift();
    if (envios.length >= 8) return socket.emit('aviso', av('Calma! Muitas mensagens seguidas.', 'hourglass'));
    envios.push(agora);
    const m = { id: crypto.randomUUID(), autor: eu.nome, ts: agora };
    const t = String(texto || '').trim().slice(0, 2000);
    if (figurinha) {
      const fig = listaFigurinhas().find((f) => f.id === figurinha);
      if (!fig) return;
      m.fig = fig.url;
    } else if (imagem) {
      const tipo = /^data:(image\/(?:jpeg|png|webp|gif));base64,/.exec(typeof imagem === 'string' ? imagem : '');
      if (!tipo || imagem.length > 3800000) return socket.emit('aviso', av('Essa imagem é grande demais.', 'triangle-alert'));
      const ext = EXTENSOES[tipo[1]];
      const buf = Buffer.from(imagem.slice(tipo[0].length), 'base64');
      if (!confereImagem(buf, ext)) return socket.emit('aviso', av('Esse arquivo não parece ser uma imagem.', 'triangle-alert'));
      try {
        fs.mkdirSync(PASTA_IMAGENS, { recursive: true });
        fs.writeFileSync(path.join(PASTA_IMAGENS, `${m.id}.${ext}`), buf);
      } catch (e) {
        console.error('Erro ao salvar imagem:', e.message);
        return;
      }
      m.img = `/imagens/${m.id}.${ext}`;
      if (t) m.texto = t;
    } else {
      if (!t) return;
      m.texto = t;
    }
    if (resposta) {
      const orig = historico[canal].find((x) => x.id === resposta);
      if (orig) m.resposta = { id: orig.id, autor: orig.autor, trecho: orig.texto ? orig.texto.slice(0, 90) : orig.img ? '[imagem]' : '[figurinha]' };
    }
    historico[canal].push(m);
    const excesso = historico[canal].length - cfg.maxHistorico;
    if (excesso > 0) {
      for (const velha of historico[canal].splice(0, excesso)) {
        if (velha.img) fs.rm(path.join(PASTA_DADOS, velha.img), { force: true }, () => {});
      }
    }
    io.emit('mensagem', { canal, m });
    registro(eu.nome).mensagens++;
    salvarHistorico();
  });

  socket.on('editar-mensagem', (dados) => {
    const { canal, id, texto } = dados || {};
    if (!acharCanal(canal)) return;
    const m = historico[canal].find((x) => x.id === id);
    const t = String(texto || '').trim().slice(0, 2000);
    if (!m || m.autor !== eu.nome || m.fig || (!t && !m.img)) return;
    m.texto = t || undefined;
    m.editado = true;
    io.emit('mensagem-editada', { canal, id, texto: m.texto || '' });
    salvarHistorico();
  });

  socket.on('apagar-mensagem', (dados) => {
    const { canal, id } = dados || {};
    if (!acharCanal(canal)) return;
    const i = historico[canal].findIndex((x) => x.id === id && x.autor === eu.nome);
    if (i < 0) return;
    const [m] = historico[canal].splice(i, 1);
    if (m.img) fs.rm(path.join(PASTA_DADOS, m.img), { force: true }, () => {});
    io.emit('mensagem-apagada', { canal, id });
    salvarHistorico();
  });

  socket.on('digitando', (canal) => {
    if (!acharCanal(canal) || Date.now() - ultimoDigitando < 2000) return;
    ultimoDigitando = Date.now();
    socket.broadcast.emit('digitando', { canal, nome: eu.nome });
  });

  socket.on('estatisticas', (cb) => {
    if (typeof cb !== 'function') return;
    cb({ lista: Object.values(estat).map((r) => ({
      nome: r.nome, call: Math.round(r.call), jogando: Math.round(r.jogando), online: Math.round(r.online),
      mensagens: r.mensagens, vitorias: r.vitorias, desde: r.desde, ultimo: r.ultimo,
    })) });
  });

  socket.on('soundboard', (som) => {
    if (!eu.voz || !SONS_SOUNDBOARD.includes(som) || Date.now() - ultimoSom < 1500) return;
    ultimoSom = Date.now();
    io.to(eu.voz).emit('soundboard', { som, nome: eu.nome });
  });

  socket.on('renomear-canal', (dados) => {
    const { id, nome } = dados || {};
    const canal = [...canaisTexto, ...canaisVoz].find((c) => c.id === id);
    const novo = String(nome || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!canal || !novo) return;
    if (novo === canal.nome) delete nomesNovos[id];
    else nomesNovos[id] = novo;
    salvarJson(ARQ_NOMES, nomesNovos);
    console.log(`  ${eu.nome} renomeou "${canal.nome}" para "${novo}"`);
    io.emit('canais', listaCanais());
  });

  socket.on('avatar', (foto) => {
    const chave = chaveAvatar(eu.nome);
    const arq = path.join(PASTA_AVATARES, chave + '.jpg');
    if (foto === null) {
      delete avatares[chave];
      fs.rm(arq, { force: true }, () => {});
    } else {
      const prefixo = 'data:image/jpeg;base64,';
      if (typeof foto !== 'string' || !foto.startsWith(prefixo) || foto.length > 500000) return;
      const buf = Buffer.from(foto.slice(prefixo.length), 'base64');
      if (buf.length < 100 || buf[0] !== 0xff || buf[1] !== 0xd8) return; // precisa ser JPEG
      try {
        fs.mkdirSync(PASTA_AVATARES, { recursive: true });
        fs.writeFileSync(arq, buf);
      } catch (e) {
        console.error('Erro ao salvar foto:', e.message);
        return;
      }
      avatares[chave] = Date.now();
    }
    salvarJson(ARQ_AVATARES, avatares);
    io.emit('avatares', avatares);
  });

  socket.on('nova-figurinha', (foto) => {
    const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,/.exec(typeof foto === 'string' ? foto : '');
    if (!m || foto.length > 2800000) return socket.emit('aviso', av('Essa figurinha é grande demais (máximo 2 MB).', 'triangle-alert'));
    const ext = EXTENSOES[m[1]];
    const buf = Buffer.from(foto.slice(m[0].length), 'base64');
    if (!confereImagem(buf, ext)) return socket.emit('aviso', av('Esse arquivo não parece ser uma imagem.', 'triangle-alert'));
    const id = crypto.randomUUID();
    try {
      fs.mkdirSync(PASTA_FIGURINHAS, { recursive: true });
      fs.writeFileSync(path.join(PASTA_FIGURINHAS, `${id}.${ext}`), buf);
    } catch (e) {
      console.error('Erro ao salvar figurinha:', e.message);
      return;
    }
    figurinhasEnviadas.push({ id, ext, autor: eu.nome, ts: Date.now() });
    salvarJson(ARQ_FIGURINHAS, figurinhasEnviadas);
    io.emit('figurinhas', listaFigurinhas());
  });

  socket.on('apagar-figurinha', (id) => {
    const i = figurinhasEnviadas.findIndex((f) => f.id === id && f.autor === eu.nome);
    if (i < 0) return;
    const [f] = figurinhasEnviadas.splice(i, 1);
    fs.rm(path.join(PASTA_FIGURINHAS, `${f.id}.${f.ext}`), { force: true }, () => {});
    salvarJson(ARQ_FIGURINHAS, figurinhasEnviadas);
    io.emit('figurinhas', listaFigurinhas());
  });

  // Relógio: o navegador pergunta a hora do servidor para sincronizar a música
  socket.on('hora', (cb) => typeof cb === 'function' && cb(Date.now()));

  socket.on('musica-adicionar', async (link) => {
    const canal = eu.voz;
    if (!canal) return;
    const videoId = idDoYoutube(link);
    if (!videoId) return socket.emit('aviso', av('Esse link não é do YouTube. Copie o link do vídeo e cole aqui.', 'triangle-alert'));
    const e = estadoMusica(canal);
    if (e.fila.length >= 100) return socket.emit('aviso', av('A fila já tem 100 músicas.', 'list-ordered'));
    const titulo = await tituloDoYoutube(videoId);
    if (eu.voz !== canal) return;
    const item = { id: crypto.randomUUID(), videoId, titulo, quem: eu.nome };
    if (!e.atual) tocarItem(canal, item);
    else e.fila.push(item);
    io.to(canal).emit('aviso', av(`${eu.nome} colocou: ${titulo}`, 'music'));
    enviarMusica(canal);
  });

  socket.on('musica-pausar', () => {
    const e = eu.voz && estadoMusica(eu.voz);
    if (!e || !e.atual || !e.tocando) return;
    e.pausadoEm = (Date.now() - e.inicio) / 1000;
    e.tocando = false;
    enviarMusica(eu.voz);
  });

  socket.on('musica-continuar', () => {
    const e = eu.voz && estadoMusica(eu.voz);
    if (!e || !e.atual || e.tocando) return;
    e.inicio = Date.now() - e.pausadoEm * 1000;
    e.tocando = true;
    enviarMusica(eu.voz);
  });

  socket.on('musica-pular', () => {
    if (!eu.voz || !estadoMusica(eu.voz).atual) return;
    io.to(eu.voz).emit('aviso', av(`${eu.nome} pulou a música`, 'skip-forward'));
    avancarMusica(eu.voz);
    enviarMusica(eu.voz);
  });

  socket.on('musica-remover', (id) => {
    const e = eu.voz && estadoMusica(eu.voz);
    if (!e) return;
    e.fila = e.fila.filter((m) => m.id !== id);
    enviarMusica(eu.voz);
  });

  // Vários navegadores avisam que a música acabou; só o primeiro aviso conta
  socket.on('musica-terminou', (dados) => {
    const e = eu.voz && estadoMusica(eu.voz);
    const { id, erro } = dados || {};
    if (!e || !e.atual || e.atual.id !== id) return;
    if (erro) io.to(eu.voz).emit('aviso', av(`"${e.atual.titulo}" não pode tocar fora do YouTube. Pulando...`, 'triangle-alert'));
    avancarMusica(eu.voz);
    enviarMusica(eu.voz);
  });

  socket.on('reels-iniciar', (plataforma, cb) => {
    const responder = typeof cb === 'function' ? cb : () => {};
    if (!eu.voz) return responder({ ok: false, motivo: 'Entre numa sala de voz primeiro.' });
    const atual = reels.get(eu.voz);
    if (atual && atual.dono !== socket.id) return responder({ ok: false, motivo: `${atual.nome} já está no Modo Reels nessa sala.` });
    const plat = plataforma === 'tiktok' ? 'TikTok' : 'Instagram';
    reels.set(eu.voz, { dono: socket.id, nome: eu.nome, plataforma: plat });
    io.to(eu.voz).emit('aviso', av(`${eu.nome} entrou no Modo Reels (${plat})`, 'smartphone'));
    enviarReels(eu.voz);
    responder({ ok: true });
  });

  function pararReels() {
    if (!eu.voz) return;
    const atual = reels.get(eu.voz);
    if (!atual || atual.dono !== socket.id) return;
    reels.delete(eu.voz);
    io.to(eu.voz).emit('aviso', av(`${eu.nome} saiu do Modo Reels`, 'smartphone'));
    enviarReels(eu.voz);
  }
  socket.on('reels-parar', pararReels);

  function sairVoz() {
    if (!eu.voz) return;
    pararReels();
    socket.to(eu.voz).emit('par-saiu', socket.id);
    socket.leave(eu.voz);
    const sala = eu.voz;
    setImmediate(() => {
      // sala vazia: para a música e limpa a fila
      if (![...usuarios.values()].some((u) => u.voz === sala)) musicas.delete(sala);
    });
    eu.voz = null;
    eu.camId = null;
    eu.telaId = null;
    jogos.saiuDaSala(socket.id, sala);
  }

  socket.on('entrar-voz', (canal) => {
    if (!canaisVoz.some((c) => c.id === canal) || eu.voz === canal) return;
    sairVoz();
    const pares = [...usuarios.values()].filter((u) => u.voz === canal).map((u) => u.id);
    eu.voz = canal;
    socket.join(canal);
    socket.emit('pares', pares);
    socket.emit('musica', { canal, ...estadoMusica(canal) });
    socket.emit('reels', { canal, ...(reels.get(canal) || { dono: null }) });
    jogos.entrouNaSala(socket, canal);
    enviarUsuarios();
  });

  socket.on('sair-voz', () => {
    sairVoz();
    enviarUsuarios();
  });

  // Repassa as mensagens de conexão WebRTC só entre quem está na mesma sala
  socket.on('sinal', (msg) => {
    const { para, dados } = msg || {};
    const outro = usuarios.get(para);
    if (!outro || !eu.voz || outro.voz !== eu.voz) return;
    io.to(para).emit('sinal', { de: socket.id, dados });
  });

  socket.on('estado', (e) => {
    if (!eu.voz || !e) return;
    eu.mudo = !!e.mudo;
    eu.surdo = !!e.surdo;
    eu.camId = typeof e.camId === 'string' ? e.camId.slice(0, 100) : null;
    eu.telaId = typeof e.telaId === 'string' ? e.telaId.slice(0, 100) : null;
    enviarUsuarios();
  });

  socket.on('disconnect', () => {
    sairVoz();
    usuarios.delete(socket.id);
    console.log(`- ${eu.nome} saiu`);
    enviarUsuarios();
  });
});

servidor.listen(cfg.porta, () => {
  console.log('');
  console.log(`  ${cfg.nome} está no ar!`);
  console.log(`  Abra no seu navegador:  http://localhost:${cfg.porta}`);
  console.log('  Para seus amigos entrarem, abra também o "2-abrir-para-amigos"');
  console.log('  (ou o "2b-link-com-nome", que cria https://distopia-bolastica.loca.lt).');
  if (cfg.senha === 'troque-esta-senha') {
    console.log('');
    console.log('  ATENÇÃO: troque a senha no arquivo configuracao.json antes de chamar os amigos!');
  }
  console.log('');
});
