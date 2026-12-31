'use strict';
// DISTOPIA BOLASTICA — o programa do PC (feito com o Electron: um navegador só para o Distopia, sem abas nem barra).
//
// Para os amigos ele só abre o link: as telas, os jogos e o visual vêm do servidor na hora, então quando o Distopia
// é atualizado ninguém precisa baixar nada de novo. No PC do dono ele também liga o servidor e o link (dono.js).

const { app, BrowserWindow, Menu, Tray, clipboard, dialog, ipcMain, nativeImage, nativeTheme, net, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const WINDOWS = process.platform === 'win32';
const VERSAO = require('./package.json').version;
const argumento = (nome) => { const a = process.argv.find((x) => x.startsWith(`--${nome}=`)); return a ? a.slice(nome.length + 3) : null; };

// Os arquivos do programa (login, cookies, cache) ficam longe da pasta de dados do servidor
app.setPath('userData', process.env.DISTOPIA_PERFIL || path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'Distopia Bolastica', 'programa'));
app.setAppUserModelId('distopia.bolastica.programa');
// Os sites (YouTube, Instagram...) recebem o mesmo nome de navegador que o Chrome manda
app.userAgentFallback = app.userAgentFallback.replace(/(Gecko\)) .*?(?=Chrome\/)/, '$1 ').replace(/ Electron\/\S+/, '');

const ajustes = require('./ajustes');
const { Dono, ehPastaDoServidor, versaoDaPasta } = require('./dono');
const compartilhar = require('./compartilhar');
const tecla = require('./tecla');

let janela = null, painel = null, bandeja = null;
let dono = null;            // só no PC de quem tem o servidor
let naPagina = false;       // a janela está mostrando o Distopia (e não uma tela nossa)?
let telaAgora = null;       // a tela nossa que está aparecendo: { tela, ...dados }
let saindo = false;
let tentarDeNovo = null, tentarAgora = null; // servidor desligado: a próxima tentativa

const icone = path.join(__dirname, 'telas', WINDOWS ? 'icone.ico' : 'icone.png');
const telaLocal = (nome) => path.join(__dirname, 'telas', nome + '.html');
const PRELOAD = path.join(__dirname, 'ponte.js');

// ================= Uma janela só =================
// Abrir o programa de novo só traz a janela que já existe para a frente
const soFechar = process.argv.includes('--fechar');
const primeira = app.requestSingleInstanceLock({ pasta: pastaPedida(process.argv), fechar: soFechar });
if (!primeira || soFechar) app.exit(0);
app.on('second-instance', (_e, _argv, _cwd, pedido) => {
  if (pedido?.fechar) return sairDeTudo(); // o instalador vai colocar uma versão nova
  if (pedido?.pasta && pedido.pasta !== dono?.pasta) usarPasta(pedido.pasta); // abriu o .exe de dentro de uma pasta do servidor
  mostrarJanela();
});

function pastaPedida(argv) {
  const a = argv.find((x) => x.startsWith('--pasta='));
  const pasta = a && path.resolve(a.slice(8).replace(/[\\/"]+$/, ''));
  return pasta && ehPastaDoServidor(pasta) ? pasta : null;
}

// ================= Começo =================
app.whenReady().then(() => {
  if (!primeira || soFechar) return;
  nativeTheme.themeSource = 'dark';
  Menu.setApplicationMenu(null);
  prepararPermissoes();
  compartilhar.preparar({ janela: () => janela, telaLocal, PRELOAD, ajustes });
  const pasta = pastaPedida(process.argv) || ajustes.ler('pasta');
  // ligou junto com o Windows: só o servidor e o ícone perto do relógio, sem janela
  if (!pasta || !process.argv.includes('--escondido')) criarJanela();
  if (pasta) usarPasta(pasta); else abrirDoAmigo();
  acertarAtalhos();
});
app.on('window-all-closed', () => { if (!dono) app.quit(); });
app.on('before-quit', (e) => {
  if (saindo) return;
  e.preventDefault();
  sairDeTudo();
});
async function sairDeTudo() {
  if (saindo) return;
  saindo = true;
  tecla.parar();
  for (const j of BrowserWindow.getAllWindows()) j.destroy(); // some da tela na hora; o servidor termina de salvar por trás
  try { await dono?.desligar(); } catch { /* sai do mesmo jeito */ }
  app.exit(0);
}

// ================= A janela =================
function criarJanela() {
  const j = ajustes.ler('janela', {});
  janela = new BrowserWindow({
    width: j.width || 1280, height: j.height || 800, x: j.x, y: j.y, minWidth: 420, minHeight: 480,
    show: false, title: 'Distopia Bolastica', icon: icone, backgroundColor: '#130e16', autoHideMenuBar: true,
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true, additionalArguments: ['--distopia-versao=' + VERSAO] },
  });
  // só aparece quando já tem o que mostrar (senão pisca uma janela branca)
  const esta = janela;
  const aparecer = () => { if (esta.isDestroyed() || esta.isVisible()) return; if (j.cheia) esta.maximize(); esta.show(); };
  esta.once('ready-to-show', aparecer);
  setTimeout(aparecer, 3000);
  let vez = null;
  const lembrar = () => {
    clearTimeout(vez);
    vez = setTimeout(() => { if (janela && !janela.isMinimized() && !janela.isFullScreen()) ajustes.guardar('janela', { ...janela.getNormalBounds(), cheia: janela.isMaximized() }); }, 600);
  };
  for (const ev of ['resize', 'move', 'maximize', 'unmaximize']) janela.on(ev, lembrar);
  // No PC do dono, o X fecha a janela (e sai da call, como fechar a aba do navegador), mas o servidor continua ligado para os amigos
  janela.on('closed', () => {
    clearTimeout(vez);
    janela = telaAgora = null;
    naPagina = false;
    tecla.parar();
    compartilhar.fecharReels();
    if (saindo) return;
    if (!dono?.querLigado || dono.estado === 'erro') return app.quit();
    if (ajustes.ler('avisou-bandeja')) return;
    ajustes.guardar('avisou-bandeja', true);
    if (WINDOWS) bandeja.displayBalloon({ iconType: 'info', title: 'O Distopia continua ligado', content: 'Seus amigos ainda conseguem entrar. Para desligar tudo, clique com o botão direito neste ícone.' });
  });
  janela.on('session-end', () => { try { dono?.servidor?.postMessage({ cmd: 'sair' }); } catch { /* já fechou */ } }); // desligando o Windows: salva o que faltava
  janela.on('focus', () => { janela.flashFrame(false); if (telaAgora?.tela === 'fora') tentarAgora?.(); });
  cuidarDaPagina(janela.webContents, { principal: true });
  janela.webContents.on('did-fail-load', (_e, codigo, _texto, url, principal) => {
    if (principal && codigo !== -3 && /^https?:/.test(url)) foraDoAr(); // (-3: a própria página cancelou)
  });
  janela.webContents.on('did-navigate', (_e, url, status) => {
    if (!/^https?:/.test(url)) return;
    if (status >= 500) return foraDoAr();
    naPagina = true;
    telaAgora = null;
  });
  let quedas = [];
  janela.webContents.on('render-process-gone', (_e, d) => {
    if (saindo || d.reason === 'clean-exit') return;
    quedas = [...quedas.filter((t) => Date.now() - t < 60000), Date.now()];
    if (quedas.length > 3) return mostrarTela('erro', { erro: 'pagina' });
    setTimeout(() => janela?.webContents.reload(), 800);
  });
}
function mostrarJanela() {
  if (!janela) { criarJanela(); if (dono) abrirDoDono(); else abrirDoAmigo(); return; }
  if (janela.isMinimized()) janela.restore();
  janela.show();
  janela.focus();
}
// Uma tela do próprio programa: colar o link, "ligando...", servidor desligado...
function mostrarTela(tela, dados = {}) {
  naPagina = false;
  telaAgora = { tela, dono: !!dono, link: ajustes.ler('link'), versao: VERSAO, ...dados };
  if (!janela) return;
  if (janela.webContents.getURL().startsWith('file:')) janela.webContents.send('tela', telaAgora);
  else janela.loadFile(telaLocal('inicio'));
}

// ================= Do lado do amigo: abrir o link =================
function arrumarLink(texto) {
  const t = String(texto || '').trim();
  const fixo = /[a-z0-9]{8,}\.srv\.us/i.exec(t); // o link de sempre, mesmo colado duas vezes ou no meio de uma frase
  if (fixo) return 'https://' + fixo[0].toLowerCase();
  const achado = /(?:https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?|https?:\/\/localhost(?::\d+)?/i.exec(t);
  if (!achado) return null;
  try {
    const u = new URL(/^https?:/i.test(achado[0]) ? achado[0] : 'https://' + achado[0]);
    if (u.protocol !== 'https:' && u.hostname !== 'localhost') return null; // sem https o navegador não libera microfone nem câmera
    return u.origin;
  } catch { return null; }
}
// O link reserva (loca.lt) mostra uma página de aviso em inglês antes do site. Este cabeçalho é o jeito que eles oferecem de pular ela.
const PULAR_AVISO = { 'bypass-tunnel-reminder': '1' };
const linkReserva = (endereco) => endereco.endsWith('.loca.lt');

// 'sim', 'fora' (não respondeu) ou 'outro' (respondeu, mas não é o Distopia)
async function ehDistopia(link) {
  try {
    const r = await net.fetch(link + '/api/oi', { cache: 'no-store', headers: linkReserva(link) ? PULAR_AVISO : {}, bypassCustomProtocolHandlers: true, signal: AbortSignal.timeout(12000) });
    const t = await r.text();
    if (r.ok && t.startsWith('distopia-bolastica')) return 'sim';
    return r.status >= 500 || r.status === 404 || r.status === 429 ? 'fora' : 'outro';
  } catch { return 'fora'; }
}
async function abrirDoAmigo() {
  clearTimeout(tentarDeNovo);
  const link = ajustes.ler('link');
  if (!link) return mostrarTela('link', { temDados: temDadosDeDono() });
  mostrarTela('entrando');
  if (await ehDistopia(link) !== 'sim') return foraDoAr();
  if (ajustes.ler('link') === link && !dono) abrirPagina(link);
}
let vezDaPagina = 0;
function abrirPagina(endereco) {
  clearTimeout(tentarDeNovo);
  compartilhar.origem(endereco);
  const { webRequest } = session.defaultSession;
  if (linkReserva(endereco)) webRequest.onBeforeSendHeaders({ urls: [endereco + '/*', endereco.replace('https:', 'wss:') + '/*'] }, (d, ok) => ok({ requestHeaders: { ...d.requestHeaders, ...PULAR_AVISO } }));
  else webRequest.onBeforeSendHeaders(null);
  const vez = ++vezDaPagina;
  janela?.loadURL(endereco + '/').catch(() => {
    // Dos erros quem cuida é o did-fail-load. Aqui é só se outra troca de tela, no mesmo instante, cancelou esta: tenta de novo.
    setTimeout(() => { if (vez === vezDaPagina && !naPagina && ['entrando', 'ligando'].includes(telaAgora?.tela)) abrirPagina(endereco); }, 800);
  });
}
// O servidor não respondeu: mostra um aviso e continua tentando sozinho
function foraDoAr() {
  clearTimeout(tentarDeNovo);
  naPagina = false;
  if (dono) {
    if (['ligado', 'por-fora'].includes(dono.estado)) { mostrarTela('ligando'); tentarDeNovo = setTimeout(abrirDoDono, 1500); } else abrirDoDono();
    return;
  }
  mostrarTela('fora');
  const link = ajustes.ler('link');
  let vezes = 0;
  tentarAgora = async () => {
    clearTimeout(tentarDeNovo);
    if (dono || ajustes.ler('link') !== link || telaAgora?.tela !== 'fora') return;
    if (await ehDistopia(link) === 'sim') { if (telaAgora?.tela === 'fora') abrirPagina(link); return; }
    clearTimeout(tentarDeNovo);
    tentarDeNovo = setTimeout(tentarAgora, Math.min(60000, 5000 * 1.12 ** vezes++)); // começa de 5 em 5 segundos e vai espaçando até 1 minuto
  };
  tentarDeNovo = setTimeout(tentarAgora, 3000);
}
// Se o link que o dono mandou já está copiado, ele aparece preenchido
async function linkCopiado() {
  try {
    const m = /https:\/\/[a-z0-9]+\.srv\.us/i.exec((await clipboard.readText()).slice(0, 2000));
    return m ? m[0].toLowerCase() : '';
  } catch { return ''; }
}
const pastaDosDados = () => process.env.DISTOPIA_DADOS || path.join(process.env.APPDATA || app.getPath('appData'), 'Distopia Bolastica');
const temDadosDeDono = () => fs.existsSync(path.join(pastaDosDados(), 'contas.json'));

// ================= Do lado do dono: servidor e link =================
async function usarPasta(pasta) {
  clearTimeout(tentarDeNovo);
  const antes = dono, novo = new Dono(pasta);
  ajustes.guardar('pasta', pasta);
  dono = novo;
  dono.on('mudou', () => { estadoDoDono(); avisarPainel(); });
  dono.on('registro', () => avisarPainel(true));
  dono.on('versao-nova', async (v) => {
    const { response } = await dialog.showMessageBox(...[janela?.isVisible() ? janela : null, {
      type: 'info', title: 'Distopia Bolastica', buttons: ['Reiniciar agora', 'Depois'], defaultId: 0, cancelId: 1, noLink: true,
      message: `Achei a versão ${v} na pasta do servidor.`, detail: 'Reiniciar leva uns segundos. Quem estiver com o Distopia aberto volta sozinho, já na versão nova. Se tiver gente em call, ela cai e é só entrar de novo.',
    }].filter(Boolean));
    if (response === 0) dono?.reiniciar();
  });
  criarBandeja();
  if (!naPagina) abrirDoDono(); // (com o Distopia aberto, a página espera e volta sozinha)
  if (antes) { antes.removeAllListeners(); await antes.desligar(); }
  if (dono === novo) await novo.ligar();
}
function abrirDoDono() {
  if (['ligado', 'por-fora'].includes(dono.estado)) return naPagina && janela?.webContents.getURL().startsWith(dono.endereco) ? null : abrirPagina(dono.endereco);
  if (dono.estado === 'erro') return mostrarTela('erro', { erro: dono.erro, pasta: dono.pasta, porta: dono.porta, registro: dono.registro.slice(-14) });
  mostrarTela('ligando');
}
let avisouPreta = false;
function avisarJanelaPreta() {
  if (avisouPreta || !janela) return;
  avisouPreta = true;
  const avisar = () => janela && dialog.showMessageBox(janela, {
    type: 'info', title: 'Distopia Bolastica', buttons: ['Entendi'], noLink: true,
    message: 'O servidor já está ligado na janela preta do 1-iniciar.', detail: 'Feche as janelas pretas (a do 1-iniciar e a do 2-abrir-para-amigos). O programa liga tudo sozinho em alguns segundos, e nada se perde.',
  }).catch(() => {});
  if (janela.isVisible()) avisar(); else janela.once('show', () => setTimeout(avisar, 300));
}
let ultimoEstado = '';
function estadoDoDono() {
  atualizarBandeja();
  if (dono.estado === ultimoEstado) return;
  ultimoEstado = dono.estado;
  // o servidor reiniciou com a página aberta: ela mesma volta (e se atualiza) sozinha
  if (dono.estado === 'ligando' && naPagina) return;
  if (dono.estado === 'erro' && !janela && !saindo) return mostrarJanela(); // ligou escondido e não deu certo: aparece para explicar
  if (dono.estado === 'por-fora') avisarJanelaPreta();
  if (dono.estado !== 'desligado') abrirDoDono();
}
function criarBandeja() {
  if (bandeja) return;
  bandeja = new Tray(icone);
  bandeja.on('click', mostrarJanela);
  atualizarBandeja();
}
let bandejaAntes = '';
function atualizarBandeja() {
  if (!bandeja || !dono) return;
  const texto = { ligado: 'servidor ligado', 'por-fora': 'servidor ligado (janela preta)', ligando: 'ligando...', erro: 'com problema', desligado: 'servidor desligado' }[dono.estado];
  const chave = [dono.estado, dono.link?.url].join();
  if (chave === bandejaAntes) return;
  bandejaAntes = chave;
  bandeja.setToolTip('Distopia Bolastica: ' + texto);
  bandeja.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir o Distopia', click: mostrarJanela },
    { label: 'Painel do dono', click: abrirPainel },
    { label: 'Copiar o link dos amigos', enabled: !!dono.link, click: () => clipboard.writeText(dono.link.url) },
    { type: 'separator' },
    { label: 'Desligar tudo e sair', click: sairDeTudo },
  ]));
}

// ----- Painel do dono -----
function abrirPainel() {
  if (!dono) return;
  if (painel) { painel.show(); return painel.focus(); }
  painel = new BrowserWindow({
    width: 780, height: 700, minWidth: 560, minHeight: 480, title: 'Painel do dono', icon: icone, backgroundColor: '#130e16', autoHideMenuBar: true, show: false,
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false, additionalArguments: ['--distopia-versao=' + VERSAO] },
  });
  cuidarDaPagina(painel.webContents, {});
  painel.once('ready-to-show', () => painel?.show());
  painel.on('closed', () => (painel = null));
  painel.loadFile(telaLocal('painel'));
}
let avisando = null;
function avisarPainel(soRegistro) {
  if (!painel || avisando) return;
  avisando = setTimeout(() => { avisando = null; painel?.webContents.send('mudou', !!soRegistro); }, soRegistro ? 400 : 60);
}
async function dadosDoPainel() {
  const { estado, erro, link, pasta, usando, porta } = dono;
  const servidor = estado === 'ligado' ? await dono.pedir('estado') : null;
  return {
    estado, erro, link, pasta, porta, usandoReserva: !!usando && usando !== pasta, servidor, versao: servidor?.versao || versaoDaPasta(usando || pasta), programa: VERSAO, registro: dono.registro.slice(-300),
    contas: servidor ? await dono.pedir('contas') : null,
    comWindows: WINDOWS && app.getLoginItemSettings({ args: ['--escondido'] }).openAtLogin, temWindows: WINDOWS,
  };
}

// ================= Páginas: o que cada uma pode =================
const enderecoCerto = () => (dono ? dono.endereco : ajustes.ler('link'));
const daPagina = (url) => { try { return new URL(url).origin === enderecoCerto(); } catch { return false; } };
const abrirFora = (url) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {}); };

function cuidarDaPagina(wc, { principal } = {}) {
  // links abrem no navegador de sempre; aqui dentro só fica o Distopia
  wc.setWindowOpenHandler(({ url }) => { abrirFora(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e) => {
    if (e.isSameDocument || (principal && daPagina(e.url)) || e.url === wc.getURL()) return;
    e.preventDefault();
    abrirFora(e.url);
  });
  wc.on('will-attach-webview', (e) => e.preventDefault());
  wc.on('context-menu', (_e, p) => menuDoBotaoDireito(wc, p));
  wc.on('before-input-event', (e, tecla_) => { if (tecla_.type === 'keyDown' && atalho(wc, tecla_)) e.preventDefault(); });
  wc.on('zoom-changed', (_e, para) => mudarZoom(wc, para === 'in' ? 0.5 : -0.5)); // Ctrl + rodinha
}
const mudarZoom = (wc, quanto) => wc.setZoomLevel(quanto === null ? 0 : Math.max(-3, Math.min(4, wc.getZoomLevel() + quanto)));
function atalho(wc, t) {
  const j = BrowserWindow.fromWebContents(wc), k = t.key.toLowerCase(), ctrl = t.control && !t.alt;
  if (t.key === 'F11') return j.setFullScreen(!j.isFullScreen()), true;
  if ((t.key === 'F5' || (ctrl && k === 'r')) && j === janela) return (naPagina ? wc.reload() : dono ? dono.reiniciar() : abrirDoAmigo()), true;
  if (ctrl && (k === '=' || k === '+')) return mudarZoom(wc, 0.5), true;
  if (ctrl && k === '-') return mudarZoom(wc, -0.5), true;
  if (ctrl && k === '0') return mudarZoom(wc, null), true;
  if (ctrl && t.shift && k === 'i') return wc.toggleDevTools(), true;
  return false;
}
function menuDoBotaoDireito(wc, p) {
  const itens = [], linha = () => { if (itens.length && itens.at(-1).type !== 'separator') itens.push({ type: 'separator' }); };
  if (p.misspelledWord) {
    for (const s of p.dictionarySuggestions.slice(0, 5)) itens.push({ label: s, click: () => wc.replaceMisspelling(s) });
    itens.push({ label: 'Adicionar ao dicionário', click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) });
    linha();
  }
  if (p.linkURL && /^https?:/.test(p.linkURL)) itens.push({ label: 'Abrir no navegador', click: () => abrirFora(p.linkURL) }, { label: 'Copiar o link', click: () => clipboard.writeText(p.linkURL) });
  if (p.mediaType === 'image') { linha(); itens.push({ label: 'Copiar a imagem', click: () => wc.copyImageAt(p.x, p.y) }, { label: 'Salvar a imagem...', click: () => wc.downloadURL(p.srcURL) }); }
  if (p.isEditable) { linha(); itens.push({ label: 'Recortar', role: 'cut', enabled: p.editFlags.canCut }, { label: 'Copiar', role: 'copy', enabled: p.editFlags.canCopy }, { label: 'Colar', role: 'paste', enabled: p.editFlags.canPaste }, { label: 'Selecionar tudo', role: 'selectAll' }); }
  else if (p.selectionText.trim()) { linha(); itens.push({ label: 'Copiar', role: 'copy' }); }
  while (itens.length && itens.at(-1).type === 'separator') itens.pop();
  if (itens.length) Menu.buildFromTemplate(itens).popup({ window: BrowserWindow.fromWebContents(wc) });
}

// Microfone, câmera e tela: só para o endereço do Distopia
function prepararPermissoes() {
  const ses = session.defaultSession;
  // (as de rede são para dois amigos na mesma casa conversarem direto, sem dar a volta pela internet)
  const pode = new Set(['media', 'display-capture', 'fullscreen', 'notifications', 'clipboard-sanitized-write', 'clipboard-read', 'screen-wake-lock', 'pointerLock', 'speaker-selection', 'automatic-fullscreen', 'persistent-storage', 'local-network', 'local-network-access', 'loopback-network']);
  const doDistopia = (url) => daPagina(url) || String(url).startsWith('file:');
  ses.setPermissionRequestHandler((wc, perm, responder, d) => responder((pode.has(perm) && doDistopia(d.requestingUrl || wc?.getURL())) || (perm === 'fullscreen' && !!wc && daPagina(wc.getURL()))));
  ses.setPermissionCheckHandler((_wc, perm, origem) => pode.has(perm) && doDistopia(origem));
  try { ses.setSpellCheckerLanguages(ses.availableSpellCheckerLanguages.includes('pt-BR') ? ['pt-BR'] : []); } catch { /* o Windows escolhe */ }
}

// ================= Conversa com as páginas =================
// Só vale o pedido que veio do Distopia (ou de uma tela nossa, para o que é "local")
const deQuem = (e) => { const f = e.senderFrame; return !f || f.parent ? 'ninguem' : f.url.startsWith('file:') ? 'local' : daPagina(f.url) ? 'pagina' : 'ninguem'; };
const atender = (nome, quem, fazer) => ipcMain.handle(nome, (e, ...a) => { if (deQuem(e) !== quem) throw new Error('não pode'); return fazer(...a); });

atender('quem-sou', 'pagina', () => ({ dono: !!dono, windows: WINDOWS, teclaGlobal: tecla.funciona(), somDoPc: compartilhar.temSom }));
atender('painel', 'pagina', () => abrirPainel());
atender('trocar-link', 'pagina', () => { if (!dono) mostrarTela('link', { trocar: true }); });
atender('proxima-tela', 'pagina', (tipo) => compartilhar.proxima(tipo));
atender('reels-abrir', 'pagina', (qual) => compartilhar.abrirReels(qual));
atender('reels-fechar', 'pagina', () => compartilhar.fecharReels());
atender('tecla', 'pagina', (codigo) => tecla.vigiar(codigo, (apertada) => janela?.webContents.send('tecla', apertada)));
atender('frente', 'pagina', () => mostrarJanela());
atender('chamar', 'pagina', () => { if (janela && !janela.isFocused()) janela.flashFrame(true); });
atender('nao-lidas', 'pagina', (n) => {
  if (WINDOWS && janela) janela.setOverlayIcon(n > 0 ? nativeImage.createFromPath(path.join(__dirname, 'telas', 'bolinha.png')) : null, n > 0 ? `${n} mensagens novas` : '');
});

atender('tela', 'local', () => telaAgora);
atender('link-copiado', 'local', () => linkCopiado());
atender('usar-link', 'local', async (texto) => {
  const link = arrumarLink(texto);
  if (!link) return 'invalido';
  const r = await ehDistopia(link);
  if (r !== 'sim') return r;
  ajustes.guardar('link', link);
  abrirPagina(link);
  return 'sim';
});
atender('voltar', 'local', () => (dono ? abrirDoDono() : abrirDoAmigo()));
atender('escolher-pasta', 'local', async () => {
  const r = await dialog.showOpenDialog(janela, { title: 'Escolha a pasta do servidor (a que tem o 1-iniciar)', properties: ['openDirectory'], defaultPath: app.getPath('desktop') });
  if (r.canceled) return 'desistiu';
  // às vezes o zip cria uma pasta dentro da outra
  const candidatas = [r.filePaths[0], ...fs.readdirSync(r.filePaths[0], { withFileTypes: true }).filter((d) => d.isDirectory()).slice(0, 200).map((d) => path.join(r.filePaths[0], d.name))];
  const pasta = candidatas.find(ehPastaDoServidor);
  if (!pasta) return 'nao-e';
  usarPasta(pasta);
  return 'sim';
});
atender('tentar-ligar', 'local', () => { if (dono) { dono.quedas = []; dono.reiniciar(); } });
atender('so-entrar', 'local', async () => { // este PC não é mais o do servidor
  ajustes.guardar('pasta', null);
  const antes = dono;
  dono = null;
  bandeja?.destroy();
  bandeja = null;
  await antes?.desligar();
  abrirDoAmigo();
});
atender('painel-dados', 'local', () => dadosDoPainel());
atender('painel-fazer', 'local', async (acao, d) => {
  if (['nova-senha', 'apagar', 'cadastro'].includes(acao)) return dono.pedir(acao, d);
  if (acao === 'reiniciar') return dono.reiniciar();
  if (acao === 'copiar') return clipboard.writeText(dono.link?.url || '');
  if (acao === 'pasta-dados') return shell.openPath(pastaDosDados());
  if (acao === 'pasta-servidor') return shell.openPath(dono.usando || dono.pasta);
  if (acao === 'com-windows') return app.setLoginItemSettings({ openAtLogin: !!d.ligar, args: ['--escondido'] });
  if (acao === 'sair') return sairDeTudo();
});
compartilhar.atender(atender);

// ================= Atalhos do Windows =================
// O instalador cria os atalhos. Aqui o do menu Iniciar ganha a "identidade" que o Windows pede para mostrar notificações.
function acertarAtalhos() {
  if (!WINDOWS || !app.isPackaged) return;
  try {
    const atalho_ = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Distopia Bolastica.lnk'), nome = 'distopia.bolastica.programa';
    if (!fs.existsSync(atalho_)) return;
    let agora = {};
    try { agora = shell.readShortcutLink(atalho_); } catch { /* escreve de novo */ }
    if (agora.appUserModelId !== nome) shell.writeShortcutLink(atalho_, 'create', { target: process.execPath, cwd: path.dirname(process.execPath), icon: process.execPath, iconIndex: 0, appUserModelId: nome });
  } catch (e) { console.error('Atalho:', e.message); }
}
