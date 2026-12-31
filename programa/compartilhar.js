'use strict';
// Transmitir a tela pelo programa: a janela que mostra as telas e janelas abertas para escolher, e o Modo Reels
// (o Instagram e o TikTok abrem numa janela do próprio programa, e só ela é transmitida).
const { BrowserWindow, desktopCapturer, screen, session, shell } = require('electron');
const os = require('os');

// O som do computador SEM o som do próprio Distopia (senão a voz da call voltaria repetida para os amigos).
// O Windows sabe separar isso desde o 10 de 2020 (versão 19041). Antes dela, a tela vai sem som.
const SOM_DO_PC = process.platform === 'win32' && Number(os.release().split('.')[2]) >= 19041 ? 'loopbackWithoutChrome' : null;

let ctx = null;          // { janela, telaLocal, PRELOAD, ajustes }
let origemCerta = null;  // o endereço do Distopia que está aberto
let aviso = null;        // o que a página disse que vai transmitir agora: { tipo, ate }
let ultima = null;       // a última tela escolhida (para tentar de novo sem perguntar)
let escolha = null;      // a janela de escolher, enquanto está aberta
let reels = null;

function preparar(c) {
  ctx = c;
  session.defaultSession.setDisplayMediaRequestHandler(async (pedido, responder) => {
    let r = null;
    try { r = await decidir(pedido); } catch (e) { console.error('Transmitir:', e); }
    try { responder(r); } catch (e) { console.error('Transmitir:', e.message); }
  });
  // Instagram e TikTok: conta e cookies separados, e sem acesso a microfone, câmera ou localização
  const ses = session.fromPartition('persist:reels');
  const pode = new Set(['fullscreen', 'automatic-fullscreen', 'clipboard-sanitized-write', 'mediaKeySystem', 'storage-access', 'top-level-storage-access', 'pointerLock']);
  ses.setPermissionRequestHandler((_wc, perm, responder) => responder(pode.has(perm)));
  ses.setPermissionCheckHandler((_wc, perm) => pode.has(perm));
}

async function decidir(pedido) {
  if (!origemCerta || new URL(pedido.securityOrigin).origin !== origemCerta) return null;
  const tipo = aviso && aviso.ate > Date.now() ? aviso.tipo : null;
  aviso = null;
  if (tipo === 'reels') {
    if (!reels) return null;
    const pagina = reels.webContents.mainFrame;
    return { video: pagina, audio: pagina, enableLocalEcho: true }; // (você continua ouvindo aí)
  }
  if (tipo === 'mesma' && ultima) return { video: ultima };
  const e = await escolher();
  if (!e) return null;
  ultima = e.fonte;
  return e.som && SOM_DO_PC && pedido.audioRequested ? { video: e.fonte, audio: SOM_DO_PC } : { video: e.fonte };
}

// ---------- Escolher a tela ----------
// As telas e as janelas são pedidas em separado: as telas aparecem na hora, e uma janela que não se deixa fotografar
// (gerenciador de senhas, por exemplo) faz só a lista de janelas esperar.
const numero = (id) => id.split(':')[1]; // "window:123456:0" -> 123456
async function listar(tipo) {
  const fontes = await desktopCapturer.getSources({ types: [tipo === 'telas' ? 'screen' : 'window'], thumbnailSize: { width: 400, height: 225 }, fetchWindowIcons: tipo !== 'telas' });
  if (escolha) escolha.fontes[tipo] = fontes;
  const foto = (f) => (f.thumbnail.isEmpty() ? '' : 'data:image/jpeg;base64,' + f.thumbnail.toJPEG(72).toString('base64'));
  if (tipo === 'telas') {
    const principal = String(screen.getPrimaryDisplay().id);
    return fontes.map((f, i) => ({ id: f.id, foto: foto(f), icone: '', nome: fontes.length < 2 ? 'Tela inteira' : `Tela ${i + 1}${f.display_id === principal ? ' (principal)' : ''}` }));
  }
  const nossas = new Set(BrowserWindow.getAllWindows().filter((j) => j !== reels).map((j) => { try { return numero(j.getMediaSourceId()); } catch { return ''; } }));
  return fontes.filter((f) => !nossas.has(numero(f.id))).map((f) => ({ id: f.id, foto: foto(f), nome: f.name, icone: f.appIcon && !f.appIcon.isEmpty() ? f.appIcon.resize({ height: 32 }).toDataURL() : '' }));
}
function escolher() {
  if (escolha) { escolha.j.focus(); return Promise.resolve(null); }
  return new Promise((ok) => {
    const mae = ctx.janela();
    const j = new BrowserWindow({
      parent: mae, modal: true, width: 900, height: 660, resizable: false, minimizable: false, maximizable: false, show: false, title: 'Transmitir a tela', backgroundColor: '#211928', autoHideMenuBar: true,
      webPreferences: { preload: ctx.PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    escolha = { j, fontes: { telas: [], janelas: [] }, resultado: null };
    j.once('ready-to-show', () => j.show());
    j.on('closed', () => {
      const r = escolha.resultado;
      escolha = null;
      mae?.focus();
      ok(r);
    });
    j.loadFile(ctx.telaLocal('escolher'));
  });
}
function atender(registrar) {
  registrar('telas-lista', 'local', (tipo) => (escolha ? listar(tipo === 'janelas' ? 'janelas' : 'telas') : []));
  registrar('telas-som', 'local', () => (SOM_DO_PC ? ctx.ajustes.ler('som-da-tela', true) : null)); // null = aqui não dá
  registrar('telas-escolher', 'local', (id, som) => {
    if (!escolha) return;
    const fonte = [...escolha.fontes.telas, ...escolha.fontes.janelas].find((f) => f.id === id);
    if (fonte) {
      if (typeof som === 'boolean') ctx.ajustes.guardar('som-da-tela', som);
      escolha.resultado = { fonte: { id: fonte.id, name: fonte.name }, som: !!som };
    }
    escolha.j.close();
  });
}

// ---------- Modo Reels ----------
const SITES = { instagram: ['Instagram', 'https://www.instagram.com/reels/'], tiktok: ['TikTok', 'https://www.tiktok.com/foryou'] };
if (process.env.DISTOPIA_TESTE_REELS) for (const s of Object.values(SITES)) s[1] = process.env.DISTOPIA_TESTE_REELS; // só para os testes automáticos
function abrirReels(qual) {
  if (!Object.hasOwn(SITES, qual)) return false;
  const [nome, url] = SITES[qual];
  if (reels && reels.qual === qual) { if (reels.isMinimized()) reels.restore(); reels.show(); return true; }
  reels?.destroy();
  const mae = ctx.janela()?.getBounds();
  const altura = Math.min(900, screen.getPrimaryDisplay().workAreaSize.height - 40);
  reels = new BrowserWindow({
    width: 520, height: altura, minWidth: 360, minHeight: 480, title: nome, backgroundColor: '#000000', autoHideMenuBar: true,
    ...(mae ? { x: Math.max(0, mae.x + mae.width - 560), y: Math.max(0, mae.y + 20) } : {}),
    // (sem descansar em segundo plano: a sala continua vendo mesmo se você colocar outra janela na frente)
    webPreferences: { partition: 'persist:reels', contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  });
  const esta = reels;
  esta.qual = qual;
  esta.on('page-title-updated', (e) => e.preventDefault());
  esta.on('closed', () => { if (reels === esta) reels = null; });
  // entrar com o Facebook, Google ou Apple abre uma janelinha: ela fica aqui dentro, com a mesma conta
  esta.webContents.setWindowOpenHandler(({ url: u }) => (/^https:\/\//.test(u) ? { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 680, autoHideMenuBar: true } } : { action: 'deny' }));
  esta.webContents.on('before-input-event', (e, t) => { if (t.type === 'keyDown' && t.key === 'F5') { e.preventDefault(); esta.webContents.reload(); } });
  esta.webContents.on('will-navigate', (e) => { if (!/^https:\/\//.test(e.url)) { e.preventDefault(); if (/^http:\/\//.test(e.url)) shell.openExternal(e.url); } });
  esta.loadURL(url).catch(() => { /* a própria página mostra o erro */ });
  return true;
}
function fecharReels() { reels?.close(); }

module.exports = {
  preparar, atender, abrirReels, fecharReels, temSom: !!SOM_DO_PC,
  origem(endereco) { origemCerta = new URL(endereco).origin; },
  proxima(tipo) { aviso = ['reels', 'mesma'].includes(tipo) ? { tipo, ate: Date.now() + 8000 } : null; return tipo !== 'reels' || !!reels; },
};
