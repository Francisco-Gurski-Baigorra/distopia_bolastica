'use strict';
// Voz, câmera, tela, Modo Reels e soundboard. As conexões de áudio/vídeo vão direto
// entre os navegadores (WebRTC); o servidor só repassa as mensagens de conexão.

let micStream = null; // o que vai para a call
let micCru = null;    // o som direto do aparelho (o anti-ruído, quando ligado, fica entre os dois)
let camStream = null;
let telaStream = null;
let mudo = false;
let surdo = false;
let mudoAntesDeSurdo = false;
let pttApertado = false;
let salaParaVoltar = null;
let reelsAtual = { dono: null };   // quem está no Modo Reels na minha sala
let meuReels = false;              // a minha transmissão de tela é o Modo Reels?
let plataformaEscolhida = null;
let membrosVozAntes = { sala: null, ids: new Set() };
const pares = new Map(); // id -> { pc, polite, fazendoOferta, ignorarOferta, envios, streams }

const temMidia = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
const temTela = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

function registrarVoz(s) {
  s.on('pares', (ids) => ids.forEach((id) => criarPar(id)));
  s.on('par-saiu', (id) => fecharPar(id));
  s.on('sinal', receberSinal);
  s.on('servidores-voz', (lista) => {
    iceServers = lista;
    for (const { pc } of pares.values()) { try { pc.setConfiguration({ ...pc.getConfiguration(), iceServers }); } catch { /* conexão já fechada */ } }
  });
  s.on('reels', (r) => {
    if (r.canal !== canalVoz) return;
    reelsAtual = r;
    if (meuReels && r.dono !== eu) encerrarReelsLocal();
    atualizarPainel();
    desenharVideos();
  });
  s.on('soundboard', ({ som, nome }) => {
    if (surdo || !Som.soundboard[som]) return;
    Som.tocarSoundboard(som);
    aviso({ texto: `${nome} tocou "${Som.soundboard[som].nome}"`, icone: Som.soundboard[som].icone, dur: 2500 });
  });
}

// Quando a conexão cai, guarda a sala para voltar sozinho
function quedaDeConexao() {
  if (!canalVoz) return;
  salaParaVoltar = canalVoz;
  sairVoz(false);
  aviso({ texto: 'A conexão caiu. Vou te colocar de volta na call quando voltar.', icone: 'radio' });
}
function reconectarVoz() {
  if (!salaParaVoltar) return;
  const sala = salaParaVoltar;
  salaParaVoltar = null;
  if (info && info.canaisVoz.some((c) => c.id === sala)) {
    entrarVoz(sala);
    aviso({ texto: 'Voltei você para a call.', icone: 'audio-lines' });
  }
}

// ================= Restrições de mídia =================
// Com o nosso anti-ruído ligado, o simples do navegador sai de cena: os dois juntos comem a voz
function restricoesMic(paraFiltro = false) {
  const id = guardar.get('mic');
  return { deviceId: id ? { ideal: id } : undefined, echoCancellation: true, noiseSuppression: !paraFiltro, autoGainControl: true };
}
const abrirMic = async (paraFiltro) => (await navigator.mediaDevices.getUserMedia({ audio: restricoesMic(paraFiltro) })).getAudioTracks()[0];
// Celular: imagem na medida (ela aparece pequena para os amigos) para não esquentar nem gastar a bateria
const soDedo = matchMedia('(hover: none) and (pointer: coarse)').matches;
let ladoCam = 'user'; // qual câmera do celular: 'user' é a da frente, 'environment' a de trás
let virouCam = false;
function restricoesCam() {
  const id = virouCam ? null : guardar.get('cam');
  const qual = id ? { deviceId: { ideal: id } } : soDedo ? { facingMode: { ideal: ladoCam } } : {};
  if (soDedo) return { ...qual, width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 24, max: 24 } };
  return { ...qual, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
}
const camEspelhada = () => (camStream?.getVideoTracks()[0]?.getSettings().facingMode || ladoCam) !== 'environment'; // só a da frente parece um espelho

// ================= Microfone (mudo, surdo, aperte-para-falar) =================
const pttLigado = () => guardar.get('ptt') === 'sim' && !soDedo; // sem teclado não tem o que apertar
const teclaPtt = () => guardar.get('ptt-tecla') || 'KeyV';
function micAtivo() {
  return !mudo && !surdo && (!pttLigado() || pttApertado);
}
function aplicarMic() {
  for (const t of [micCru, ...(micStream?.getAudioTracks() || [])]) if (t) t.enabled = micAtivo();
}
// Troca o som que vai para os amigos sem derrubar a conexão
function trocarMic(novo) {
  const velho = micStream.getAudioTracks()[0];
  if (velho === novo) return;
  novo.enabled = micAtivo();
  for (const par of pares.values()) {
    const sender = par.envios.get(velho);
    if (!sender) continue;
    par.envios.delete(velho);
    par.envios.set(novo, sender);
    sender.replaceTrack(novo).catch((e) => console.warn('Troca do microfone:', e.message));
  }
  micStream.removeTrack(velho);
  micStream.addTrack(novo);
  const a = analisadores.get(micStream.id); // a luz de "falando" passa a olhar o som novo
  if (a) { try { a.src.disconnect(); } catch { /* ok */ } analisadores.delete(micStream.id); }
  monitorarFala(eu, micStream);
}

// ================= Anti-ruído do microfone =================
const querAntiRuido = () => AntiRuido.funciona && guardar.get('anti-ruido') === 'sim';
let filtroMic = null;            // o filtro em uso (anti-ruido.js), ou null
let ligandoFiltro = false;
let filtroParouEm = -Infinity;
let filaMic = Promise.resolve(); // uma troca de cada vez, mesmo apertando o botão várias vezes seguidas
const naFilaMic = (f) => (filaMic = filaMic.then(f).catch((e) => console.warn('Microfone:', e)).then(atualizarPainel));

function alternarAntiRuido() {
  const ligar = !querAntiRuido();
  guardar.set('anti-ruido', ligar ? 'sim' : 'nao');
  Som.tocar(ligar ? 'pop' : 'clique');
  atualizarPainel();
  naFilaMic(aplicarAntiRuido);
}
// Deixa o microfone do jeito escolhido. Enquanto o filtro carrega (ou se ele falhar), os amigos continuam
// ouvindo o microfone normal.
async function aplicarAntiRuido() {
  const antes = micCru;
  if (!antes || querAntiRuido() === !!filtroMic) return;
  if (!querAntiRuido()) return abrirDeNovo(null);
  let filtro = null, erro = null;
  ligandoFiltro = true;
  atualizarPainel();
  try { filtro = await AntiRuido.criar(() => { if (filtroMic === filtro) filtroParou(); }); } catch (e) { erro = e; }
  ligandoFiltro = false;
  if (micCru !== antes || !querAntiRuido()) return filtro?.desligar(); // saiu da call ou mudou de ideia
  if (filtro) return abrirDeNovo(filtro);
  if (erro.precisaDeClique) window.addEventListener('pointerdown', () => naFilaMic(aplicarAntiRuido), { once: true });
  else desistirDoFiltro(erro);
}
// O Chrome reaproveita o microfone que já está aberto, com o anti-ruído simples dele junto. Para abrir do
// outro jeito, precisa fechar antes: são uns 200 ms sem som.
async function abrirDeNovo(filtro) {
  const antes = micCru;
  antes.stop();
  let cru = await abrirMic(!!filtro).catch(() => null);
  if (!cru && filtro) { filtro.desligar(); filtro = null; cru = await abrirMic().catch(() => null); }
  if (micCru !== antes) { cru?.stop(); filtro?.desligar(); return; } // saiu da call enquanto abria
  if (!cru) return aviso({ texto: 'Perdi o microfone. Veja se ele está ligado e escolha de novo nas configurações.', icone: 'mic-off', dur: 9000 });
  if (filtroMic !== filtro) filtroMic?.desligar();
  micCru = cru;
  filtroMic = filtro;
  filtro?.entrar(cru);
  trocarMic(filtro ? filtro.track : cru);
}
// O filtro parou sozinho: volta na hora para o som normal e tenta ligar mais uma vez
function filtroParou() {
  filtroMic = null;
  if (!micCru) return;
  trocarMic(micCru);
  const deNovo = performance.now() - filtroParouEm < 60000;
  filtroParouEm = performance.now();
  if (deNovo) { desistirDoFiltro(new Error('parou duas vezes')); naFilaMic(() => abrirDeNovo(null)); } else setTimeout(() => naFilaMic(aplicarAntiRuido), 1500);
  atualizarPainel();
}
function desistirDoFiltro(e) {
  console.warn('Anti-ruído:', e);
  guardar.set('anti-ruido', 'nao');
  aviso({ texto: 'Não consegui ligar o anti-ruído. Seu microfone continua funcionando normal.', icone: 'triangle-alert' });
}

async function entrarVoz(id) {
  if (canalVoz === id) return;
  if (!temMidia) {
    aviso({ texto: 'Voz, câmera e tela só funcionam por um endereço https:// ou em localhost.', icone: 'lock' });
    return;
  }
  if (canalVoz) sairVoz();
  canalVoz = id;
  atualizarPainel();
  window.Cel?.entrouNaCall();
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: restricoesMic() });
    micCru = micStream.getAudioTracks()[0];
    aplicarMic();
  } catch (e) {
    micStream = micCru = null;
    aviso({ texto: 'Não consegui usar o microfone, você vai entrar só ouvindo.', icone: 'mic-off' });
  }
  if (canalVoz !== id) { // trocou de sala enquanto esperava
    micStream?.getTracks().forEach((t) => t.stop());
    micStream = micCru = null;
    return;
  }
  Som.contexto();
  if (window.musicaSaiuDaSala) musicaSaiuDaSala();
  socket.emit('entrar-voz', id);
  enviarEstado();
  if (window.sincronizarMusica) sincronizarMusica();
  tocarPum('entrada');
  if (micStream) monitorarFala(eu, micStream);
  if (querAntiRuido()) naFilaMic(aplicarAntiRuido);
  atualizarPainel();
  desenharCanais();
  desenharVideos();
  atualizarStatusEu();
}

function sairVoz(avisarServidor = true) {
  if (!canalVoz) return;
  if (avisarServidor && socket && socket.connected) socket.emit('sair-voz');
  if (avisarServidor) tocarPum('saida');
  for (const id of [...pares.keys()]) fecharPar(id);
  for (const s of [micStream, camStream, telaStream]) s?.getTracks().forEach((t) => t.stop());
  micCru?.stop();
  filtroMic?.desligar();
  micStream = micCru = filtroMic = camStream = telaStream = null;
  encerrarEnvioTela();
  canalVoz = null;
  if (window.musicaSaiuDaSala) musicaSaiuDaSala();
  if (window.fecharJogoLocal) fecharJogoLocal();
  meuReels = false;
  reelsAtual = { dono: null };
  if (window.sincronizarMusica) sincronizarMusica();
  pararAnalisadores();
  $('#painel-soundboard').hidden = true;
  $('#painel-volumes').hidden = true;
  atualizarPainel();
  desenharCanais();
  desenharVideos();
  atualizarStatusEu();
  window.Cel?.saiuDaCall(!avisarServidor);
}

function enviarEstado() {
  if (!canalVoz || !socket) return;
  socket.emit('estado', {
    mudo: mudo || surdo,
    surdo,
    camId: camStream ? camStream.id : null,
    telaId: telaStream ? telaStream.id : null,
  });
}

function alternarMic() {
  if (surdo) return alternarSurdo(); // desligar o surdo devolve o microfone
  mudo = !mudo;
  aplicarMic();
  Som.tocar(mudo ? 'clique' : 'pop');
  enviarEstado();
  atualizarPainel();
}

function alternarSurdo() {
  surdo = !surdo;
  if (surdo) { mudoAntesDeSurdo = mudo; mudo = true; } else { mudo = mudoAntesDeSurdo; }
  Som.surdo = surdo;
  aplicarMic();
  aplicarVolumesUsuarios();
  if (window.aplicarVolumeMusica) aplicarVolumeMusica();
  enviarEstado();
  atualizarPainel();
  desenharVideos();
}

// ---------- Aperte para falar ----------
function ehDigitacao(alvo) {
  return alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.tagName === 'SELECT' || alvo.isContentEditable);
}
window.addEventListener('keydown', (e) => {
  if (!pttLigado() || e.code !== teclaPtt() || ehDigitacao(e.target) || pttApertado) return;
  pttApertado = true;
  aplicarMic();
  atualizarPainel();
});
window.addEventListener('keyup', (e) => {
  if (e.code !== teclaPtt() || !pttApertado) return;
  pttApertado = false;
  aplicarMic();
  atualizarPainel();
});
window.addEventListener('blur', () => { if (pttApertado && !doPrograma.teclaGlobal) { pttApertado = false; aplicarMic(); atualizarPainel(); } });

// ================= Câmera e tela =================
async function alternarCam() {
  if (camStream) {
    camStream.getTracks().forEach((t) => { pararDeEnviar(t); t.stop(); });
    camStream = null;
  } else {
    let s;
    try {
      s = await navigator.mediaDevices.getUserMedia({ video: restricoesCam() });
    } catch (e) {
      aviso({ texto: 'Não consegui ligar a câmera (' + e.name + ').', icone: 'video-off' });
      return;
    }
    if (!canalVoz) { s.getTracks().forEach((t) => t.stop()); return; }
    camStream = s;
    camStream.getTracks().forEach((t) => enviarParaTodos(t, camStream));
    if (window.Cel) navigator.mediaDevices.enumerateDevices().then((l) => { Cel.podeVirar = l.filter((d) => d.kind === 'videoinput').length > 1; desenharVideos(); });
  }
  enviarEstado();
  atualizarPainel();
  desenharVideos();
}

// Celular: troca entre a câmera da frente e a de trás (o Android só abre a outra depois de fechar a primeira)
let virando = false;
async function virarCam() {
  if (!camStream || virando) return;
  virando = true;
  const antes = camStream, velho = camStream.getVideoTracks()[0], lado = ladoCam;
  const idVelho = velho.getSettings().deviceId;
  const abrir = async (extra) => (await navigator.mediaDevices.getUserMedia({ video: { ...restricoesCam(), ...extra } })).getVideoTracks()[0];
  velho.stop();
  virouCam = true;
  ladoCam = lado === 'user' ? 'environment' : 'user';
  let novo = await abrir().catch(() => null);
  if (novo && novo.getSettings().deviceId === idVelho) { // o aparelho não disse qual é a de trás: pega a próxima da lista
    const outra = (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === 'videoinput' && d.deviceId !== idVelho);
    if (outra) { novo.stop(); novo = await abrir({ facingMode: undefined, deviceId: { exact: outra.deviceId } }).catch(() => null); }
  }
  if (!novo) { ladoCam = lado; novo = await abrir({ facingMode: undefined, deviceId: { exact: idVelho } }).catch(() => null); aviso({ texto: 'Não consegui abrir a outra câmera.', icone: 'video-off' }); }
  virando = false;
  if (camStream !== antes) { novo?.stop(); return; } // desligou a câmera enquanto virava
  if (!novo) return alternarCam();
  trocarTrack(camStream, velho, novo);
  desenharVideos();
}

// fechou a janela de escolher a tela sem escolher nada (o programa do PC usa outro nome para a mesma coisa)
const desistiu = (e) => e.name === 'NotAllowedError' || (!!window.programa && e.name === 'AbortError');
async function alternarTela() {
  if (telaStream) return pararTela();
  if (!temTela) {
    aviso({ texto: 'Este navegador não consegue compartilhar a tela. Use Chrome, Edge ou Firefox no computador.', icone: 'monitor-off' });
    return;
  }
  let s;
  try {
    s = await navigator.mediaDevices.getDisplayMedia({
      video: qualidadeTela(),
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, restrictOwnAudio: true },
      systemAudio: 'include',
    });
  } catch (e) {
    // no programa: se foi o som do computador que não deixou, transmite a mesma tela sem ele
    if (window.programa && !desistiu(e)) {
      await programa.proximaTela('mesma');
      s = await navigator.mediaDevices.getDisplayMedia({ video: qualidadeTela() }).catch(() => null);
      if (s) avisarSomRecusado();
    }
    if (!s) {
      if (!desistiu(e)) aviso({ texto: 'Não consegui compartilhar a tela (' + e.name + ').', icone: 'monitor-off' });
      return;
    }
  }
  if (!canalVoz) { s.getTracks().forEach((t) => t.stop()); return; }
  telaStream = s;
  const video = telaStream.getVideoTracks()[0];
  if (!telaStream.getAudioTracks().length && !window.programa) avisarSemSom(video); // (no programa, o som é uma escolha na hora)
  if (window.programa) telaStream.getAudioTracks()[0]?.addEventListener('ended', () => { if (telaStream === s) avisarSomRecusado(); });
  if (video) video.addEventListener('ended', pararTela); // botão "parar" do navegador
  atualizarPainel();
  desenharVideos();
  await iniciarEnvioTela(false); // nitidez ou fluidez (tela.js)
  if (telaStream !== s) return; // parou ou saiu da sala enquanto isso
  telaStream.getTracks().forEach((t) => enviarParaTodos(t, telaStream));
  enviarEstado();
}

const avisarSomRecusado = () => aviso({ texto: 'Seu Windows não deixou mandar o som do computador, então a tela está indo sem som. Ele precisa ser o Windows 10 atualizado ou o 11.', icone: 'volume-x', dur: 12000 });
// Explica por que a tela foi compartilhada sem som e o que escolher da próxima vez
function avisarSemSom(video) {
  const tipo = video && video.getSettings ? video.getSettings().displaySurface : '';
  const texto = tipo === 'window'
    ? 'Janela não manda som. Para ter som: pare e compartilhe a TELA INTEIRA marcando "Compartilhar áudio do sistema".'
    : tipo === 'browser'
      ? 'Sem som: pare e compartilhe de novo marcando "Compartilhar áudio da guia".'
      : 'Sem som: pare e compartilhe de novo marcando a opção de compartilhar áudio.';
  aviso({ texto, icone: 'volume-x', dur: 12000 });
}

function pararTela() {
  if (!telaStream) return;
  telaStream.getTracks().forEach((t) => { pararDeEnviar(t); t.stop(); });
  telaStream = null;
  encerrarEnvioTela();
  if (meuReels) {
    window.programa?.fecharReels();
    meuReels = false;
    if (socket && socket.connected) socket.emit('reels-parar');
  }
  enviarEstado();
  atualizarPainel();
  desenharVideos();
}

// ================= Painel de voz =================
function atualizarPainel() {
  aplicarRecolher();
  window.Cel?.atualizarFolha();
  $('#painel-voz').hidden = !canalVoz;
  if (!canalVoz) acertarTeclaGlobal();
  if (!canalVoz || !info) return;
  $('#voz-nome').textContent = info.canaisVoz.find((c) => c.id === canalVoz)?.nome || '';
  const mic = $('#bt-mic');
  const micDesligado = mudo || surdo;
  trocarIcone(mic, micDesligado ? 'mic-off' : 'mic');
  mic.className = micDesligado ? 'desligado' : pttLigado() && pttApertado ? 'ligado' : '';
  mic.title = micDesligado ? 'Ligar microfone' : 'Desligar microfone';
  const ruido = $('#bt-ruido');
  ruido.hidden = !AntiRuido.funciona;
  ruido.disabled = !micStream;
  ruido.classList.toggle('ligado', querAntiRuido());
  ruido.classList.toggle('carregando', ligandoFiltro);
  ruido.setAttribute('aria-checked', querAntiRuido());
  ruido.title = !micStream ? 'Você entrou sem microfone' : querAntiRuido() ? 'Desligar o anti-ruído' : 'Tirar do seu microfone o barulho de teclado, ventilador, cachorro...';
  $('#ruido-texto').textContent = ligandoFiltro ? 'Ligando o anti-ruído...' : 'Anti-ruído';
  const bs = $('#bt-surdo');
  trocarIcone(bs, surdo ? 'headphone-off' : 'headphones');
  bs.className = surdo ? 'desligado' : '';
  bs.title = surdo ? 'Voltar a ouvir' : 'Ensurdecer (não ouvir ninguém)';
  const cam = $('#bt-cam');
  trocarIcone(cam, camStream ? 'video' : 'video-off');
  cam.className = camStream ? 'ligado' : '';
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
      ? `Você está transmitindo o ${reelsAtual.plataforma} para a sala`
      : `${reelsAtual.nome} está no Modo Reels (${reelsAtual.plataforma})`;
    $('#bt-reels-sair').hidden = reelsAtual.dono !== eu;
  }
  const ptt = pttLigado() && !mudo && !surdo;
  $('#aviso-ptt').hidden = !ptt;
  $('#aviso-ptt').classList.toggle('falando', pttApertado);
  $('#tecla-ptt-nome').textContent = nomeTecla(teclaPtt());
  acertarTeclaGlobal();
}

$('#bt-mic').onclick = alternarMic;
$('#bt-ruido').onclick = alternarAntiRuido;
$('#bt-surdo').onclick = alternarSurdo;
$('#bt-cam').onclick = alternarCam;
$('#bt-tela').onclick = () => { if (meuReels) return aviso({ texto: 'Saia do Modo Reels antes de compartilhar a tela.', icone: 'smartphone' }); alternarTela(); };
$('#bt-sair').onclick = () => sairVoz();

// ================= Modo Reels =================
const URL_REELS = { instagram: 'https://www.instagram.com/reels/', tiktok: 'https://www.tiktok.com/foryou' };

$('#bt-reels').onclick = () => {
  if (meuReels) return pararTela();
  if (!temTela) return aviso({ texto: 'O Modo Reels só funciona no Chrome ou Edge do computador.', icone: 'smartphone' });
  if (reelsAtual.dono && reelsAtual.dono !== eu) return aviso({ texto: `${reelsAtual.nome} já está no Modo Reels.`, icone: 'smartphone' });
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
    if (window.programa) programa.abrirReels(plataformaEscolhida); else window.open(URL_REELS[plataformaEscolhida], '_blank');
  };
});

$('#bt-reels-comecar').onclick = async () => {
  if (!plataformaEscolhida || !canalVoz) return;
  if (window.programa && !await programa.proximaTela('reels')) return programa.abrirReels(plataformaEscolhida); // fecharam a janela do app: abre de novo
  let s;
  try {
    s = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: 'browser', ...qualidadeTela() },
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false },
      preferCurrentTab: false,
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
      systemAudio: 'exclude',
    });
  } catch (e) {
    if (!desistiu(e)) aviso({ texto: 'Não consegui começar a transmissão (' + e.name + ').', icone: 'monitor-off' });
    return;
  }
  // garante a vaga (só uma pessoa por sala)
  const resposta = await new Promise((ok) =>
    socket.timeout(5000).emit('reels-iniciar', plataformaEscolhida, (err, r) => ok(err ? { ok: false, motivo: 'O servidor não respondeu.' } : r)));
  if (!resposta.ok || !canalVoz) {
    s.getTracks().forEach((t) => t.stop());
    aviso({ texto: resposta.motivo || 'Não deu para entrar no Modo Reels.', icone: 'smartphone' });
    return;
  }
  if (!s.getAudioTracks().length && !window.programa) avisarSemSom(s.getVideoTracks()[0]);
  $('#dlg-reels').close();
  if (telaStream) pararTela();
  meuReels = true;
  telaStream = s;
  const video = telaStream.getVideoTracks()[0];
  if (video) video.addEventListener('ended', pararTela);
  iniciarEnvioTela(true);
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
    encerrarEnvioTela();
    enviarEstado();
  }
}

// ================= Conexões WebRTC (uma por amigo) =================
function criarPar(id) {
  if (pares.has(id)) return pares.get(id);
  const pc = new RTCPeerConnection({ iceServers, bundlePolicy: 'max-bundle' });
  const par = { id, pc, polite: eu < id, fazendoOferta: false, ignorarOferta: false, envios: new Map(), streams: new Map() };
  pares.set(id, par);

  pc.onicecandidate = ({ candidate }) => {
    if (candidate) socket.emit('sinal', { para: id, dados: { candidate } });
  };
  pc.onnegotiationneeded = () => negociar(par);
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
  vigiarVoz(par);
  pc.onconnectionstatechange = () => {
    clearTimeout(par.esperandoVoltar);
    if (pc.connectionState === 'connected') {
      clearTimeout(par.vigia);
      par.vigia = null;
      const gelo = pc.getReceivers()[0]?.transport?.iceTransport;
      if (gelo) gelo.onselectedcandidatepairchange = () => setTimeout(verCaminho, 300, par); // trocou de caminho
      window.Cel?.oQueVejo();
      return verCaminho(par);
    }
    if (!par.vigia && pc.connectionState !== 'closed') vigiarVoz(par);
    // caiu no meio da call: se não voltar logo, procura outro caminho (o navegador sozinho levaria uns 30 segundos)
    if (pc.connectionState === 'disconnected') par.esperandoVoltar = setTimeout(() => pc.connectionState === 'disconnected' && pc.restartIce(), 2500);
    if (pc.connectionState === 'failed') pc.restartIce();
  };

  if (micStream) micStream.getTracks().forEach((t) => enviarTrack(par, t, micStream));
  else pc.addTransceiver('audio', { direction: 'recvonly' });
  if (camStream) camStream.getTracks().forEach((t) => enviarTrack(par, t, camStream));
  if (telaStream) telaStream.getTracks().forEach((t) => enviarTrack(par, t, telaStream));
  return par;
}

// Enquanto a voz com um amigo não ligar, avisa de vez em quando e diz o que fazer (as tentativas continuam sozinhas)
function vigiarVoz(par, esperar = 18000) {
  par.vigia = setTimeout(() => {
    const nome = usuarios.find((x) => x.id === par.id)?.nome || 'um amigo';
    const pelaPonte = iceServers.some((s) => [].concat(s.urls).some((u) => u.includes('.srv.us')));
    aviso({ texto: `Não consegui conectar a voz com ${nome}. ${pelaPonte ? 'Vou continuar tentando.' : 'Abram os dois o Distopia pelo link que termina em .srv.us.'}`, icone: 'triangle-alert', dur: 9000 });
    vigiarVoz(par, 60000);
  }, esperar);
}

// A conexão ficou direta ou está passando pela ponte do servidor? A ponte tem mais atraso e usa a internet
// de quem abriu o servidor, então a câmera e a tela vão mais leves por ela.
async function verCaminho(par) {
  par.viuCaminhoEm = performance.now();
  let st;
  try { st = await par.pc.getStats(); } catch { return; }
  let dupla = null;
  for (const s of st.values()) if (s.type === 'transport' && s.selectedCandidatePairId) dupla = st.get(s.selectedCandidatePairId);
  if (!dupla) for (const s of st.values()) if (s.type === 'candidate-pair' && s.selected) dupla = s; // Firefox
  if (!dupla) return;
  const pelaPonte = [dupla.localCandidateId, dupla.remoteCandidateId].some((id) => st.get(id)?.candidateType === 'relay');
  if (pelaPonte === !!par.pelaPonte) return;
  par.pelaPonte = pelaPonte;
  if (par.tela) aplicarEnvioTela(par);
  desenharVideos();
}

async function negociar(par) {
  try {
    par.fazendoOferta = true;
    await par.pc.setLocalDescription();
    socket.emit('sinal', { para: par.id, dados: { description: par.pc.localDescription } });
    par.ofertaEm = performance.now();
  } catch (e) {
    console.error(e);
  } finally {
    par.fazendoOferta = false;
  }
}
// O pedido de conexão ficou sem resposta (a internet do amigo piscou bem na hora): manda de novo, senão a câmera ou a
// tela de alguém nunca apareceria para ele
function cobrarResposta(par) {
  if (par.pc.signalingState !== 'have-local-offer' || par.fazendoOferta || performance.now() - (par.ofertaEm || 0) < 5000) return;
  par.ofertaEm = performance.now();
  socket.emit('sinal', { para: par.id, dados: { description: par.pc.localDescription } });
}

async function receberSinal({ de, dados }) {
  if (!canalVoz) return;
  if (dados && dados.tela) return receberRecadoTela(de, dados.tela); // qualidade da transmissão (tela.js)
  if (dados && dados.vejo) return receberVejo(de, dados.vejo); // o que o celular do amigo está mostrando (tela.js)
  const par = pares.get(de) || criarPar(de);
  const { pc } = par;
  try {
    if (dados.description) {
      const d = dados.description;
      // (se ainda estou lendo a resposta do meu pedido, a conexão já vai ficar livre: não é colisão. Sem isso, às vezes
      // quem entrava com alguém transmitindo não recebia a imagem)
      const livre = !par.fazendoOferta && (pc.signalingState === 'stable' || par.lendoResposta);
      const colisao = d.type === 'offer' && !livre;
      par.ignorarOferta = !par.polite && colisao;
      if (par.ignorarOferta) return;
      par.lendoResposta = d.type === 'answer';
      try { await pc.setRemoteDescription(d); } finally { par.lendoResposta = false; }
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
  if (par.envios.has(track)) return; // já está indo para este amigo
  const sender = par.pc.addTrack(track, stream);
  par.envios.set(track, sender);
  if (stream === telaStream && track.kind === 'video') prepararEnvioTela(par, sender);
  else if (stream === camStream && track.kind === 'video') ajustarCamera(par);
}
function enviarParaTodos(track, stream) {
  for (const par of pares.values()) enviarTrack(par, track, stream);
}
function pararDeEnviar(track) {
  for (const par of pares.values()) {
    const sender = par.envios.get(track);
    if (sender) {
      if (par.tela && par.tela.sender === sender) par.tela = null;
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
  clearTimeout(par.esperandoVoltar);
  clearTimeout(par.vigia);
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
    const bt = botaoIcone('volume-2', '', '', 'Silenciar a transmissão só para você');
    const faixa = document.createElement('input');
    faixa.type = 'range';
    faixa.min = 0;
    faixa.max = 100;
    faixa.title = 'Volume da transmissão (só para você)';
    vol.append(bt, faixa);
    vol.addEventListener('dblclick', (ev) => ev.stopPropagation());
    vol.addEventListener('click', (ev) => ev.stopPropagation());
    bt.onclick = () => {
      const k = 'vol-tela-mudo:' + d.dataset.nome;
      guardar.set(k, guardar.get(k) === 'sim' ? 'nao' : 'sim');
      aplicarVolumeTela(d);
    };
    faixa.oninput = (ev) => {
      guardar.set('vol-tela:' + d.dataset.nome, ev.target.value);
      if (Number(ev.target.value) > 0) guardar.set('vol-tela-mudo:' + d.dataset.nome, 'nao');
      aplicarVolumeTela(d);
    };
    d.append(vol);
    montarControlesTela(d); // qualidade e tela cheia (tela.js)
  } else {
    d.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      if (d.dataset.nome && !window.Cel?.ativo) abrirCartao(d.dataset.nome, d);
    });
    // botão de volume no canto do vídeo (só aparece nos outros, não em você)
    const bv = botaoIcone('volume-2', '', 'bt-vol-tile', 'Volume desta pessoa (só para você)');
    bv.addEventListener('click', (ev) => { ev.stopPropagation(); if (d.dataset.nome) abrirCartao(d.dataset.nome, bv); });
    bv.addEventListener('dblclick', (ev) => ev.stopPropagation());
    d.append(bv);
  }
  v.addEventListener('resize', () => d.classList.toggle('em-pe', v.videoHeight > v.videoWidth * 1.05)); // câmera de celular em pé
  d.addEventListener('dblclick', () => {
    if (window.Cel?.ativo) return; // no celular, um toque já amplia (celular.js)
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
  const calado = guardar.get('vol-tela-mudo:' + nome) === 'sim' || volume === 0;
  v.volume = Math.max(0, Math.min(1, volume / 100));
  v.muted = calado || surdo;
  const caixa = t.querySelector('.vol-tela');
  caixa.querySelector('input').value = volume;
  trocarIcone(caixa.querySelector('button'), calado ? 'volume-x' : volume < 40 ? 'volume-1' : 'volume-2');
}

function atualizarTile(t, o) {
  const v = t.querySelector('video');
  const temVideo = !!(o.stream && o.stream.getVideoTracks().length);
  const alvo = temVideo ? o.stream : null;
  t.dataset.nome = o.nome;
  t.dataset.id = o.id || '';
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
  const rot = t.querySelector('.rotulo');
  rot.replaceChildren();
  if (o.icone) rot.append(icone(o.icone));
  if (o.surdo) rot.append(icone('headphone-off', 'vermelho'));
  else if (o.mudo) rot.append(icone('mic-off', 'vermelho'));
  rot.append(textoSpan(o.rotulo));
  if (o.pelaPonte) {
    const ic = icone('waypoints', 'pela-ponte');
    ic.append(Object.assign(document.createElementNS('http://www.w3.org/2000/svg', 'title'), { textContent: 'A internet de vocês dois não deixa ligar direto, então a voz passa pela ponte do servidor (com um pouquinho de atraso).' }));
    rot.append(ic);
  }
  const bv = t.querySelector('.bt-vol-tile');
  if (bv) bv.hidden = !o.id || o.id === eu;
  const u = o.id && o.id !== eu ? usuarios.find((x) => x.id === o.id) : null;
  const m = u && !t.classList.contains('tela') ? marcaVolume(u) : null;
  if (m) rot.append(m);
  t.querySelector('.carregando').hidden = !o.carregando;
  t.style.order = o.ordem;
}

function desenharVideos() {
  $('#area-video').hidden = !canalVoz;
  const desejados = new Set();
  let quantos = 0;

  if (canalVoz) {
    const naSala = usuarios.filter((u) => u.voz === canalVoz);
    if (!naSala.some((u) => u.id === eu)) naSala.unshift({ id: eu, nome: meuNome, mudo });
    quantos = naSala.length;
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
          id: u.id,
          nome: u.nome,
          icone: eReels ? 'smartphone' : 'monitor-up',
          rotulo: eReels ? `${u.nome} — ${reelsAtual.plataforma}` : u.nome + ' — tela',
          stream: s, mutar: souEu, carregando: !s, ordem: 0,
        });
      }

      const cam = souEu ? camStream : (u.camId ? par?.streams.get(u.camId) : null);
      const chave = 'u:' + u.id;
      desejados.add(chave);
      atualizarTile(obter(chave, () => novoTile('pessoa')), {
        id: u.id,
        nome: u.nome, rotulo: u.nome + (souEu ? ' (você)' : ''), stream: cam, mutar: true,
        espelhar: souEu && camEspelhada(), mudo: souEu ? mudo || surdo : u.mudo, surdo: souEu ? surdo : u.surdo, pelaPonte: !!par?.pelaPonte, ordem: 1,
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
        a.dataset.nome = u ? u.nome : '';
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
  if (canalVoz) window.Cel?.desenhouVideos(quantos);
  aplicarVolumesUsuarios();
  if (window.atualizarCamerasNosJogos) atualizarCamerasNosJogos();
  // alguém entrou ou saiu com o painel de volumes aberto: atualiza a lista
  if (!$('#painel-volumes').hidden && quemNaCall() !== assinaturaVolumes) desenharPainelVolumes();
}

// Câmeras ligadas na sala (para as miniaturas durante os jogos)
function camerasDaSala() {
  if (!canalVoz) return [];
  const lista = [];
  for (const u of usuarios.filter((x) => x.voz === canalVoz)) {
    const souEu = u.id === eu;
    const stream = souEu ? camStream : (u.camId ? pares.get(u.id)?.streams.get(u.camId) : null);
    if (stream && stream.getVideoTracks().length) lista.push({ id: u.id, nome: u.nome, stream, espelho: souEu && camEspelhada() });
  }
  return lista;
}

// ---------- Volume de cada pessoa (só para você) ----------
// ================= Volume de cada pessoa (só para você) =================
// 100% = normal. Dá para abaixar quem está estourado ou aumentar (até 200%) quem fala baixinho.
// Os outros da call não percebem nada: muda só no seu computador.
function volumeUsuario(nome) {
  const v = Number(guardar.get('vol-user:' + nome));
  return Number.isFinite(v) && guardar.get('vol-user:' + nome) !== null ? Math.max(0, Math.min(200, v)) : 100;
}
const usuarioCalado = (nome) => guardar.get('mudo-user:' + nome) === 'sim';
const volumeMexido = (nome) => usuarioCalado(nome) || volumeUsuario(nome) !== 100;

const reforcos = new Map(); // elemento <audio> -> { src, ganho, stream } (para passar de 100%)
let esperandoSom = false;
function aplicarVolumesUsuarios(redesenharMarcas) {
  const ctx = typeof Som !== 'undefined' && Som.contexto ? Som.contexto() : null;
  for (const a of document.querySelectorAll('#audios audio')) {
    const nome = a.dataset.nome;
    const vol = volumeUsuario(nome);
    const calado = surdo || usuarioCalado(nome) || vol === 0;
    let r = reforcos.get(a);
    if (r && r.stream !== a.srcObject) { desligarReforco(a); r = null; }
    // o navegador às vezes deixa o som "pausado" até um clique; quando liberar, aplica de novo
    if (vol > 100 && !calado && ctx && ctx.state !== 'running' && !esperandoSom) {
      esperandoSom = true;
      ctx.resume().catch(() => {}).finally(() => {
        esperandoSom = false;
        if (ctx.state === 'running') aplicarVolumesUsuarios();
      });
    }
    // acima de 100% o som passa por um amplificador; o <audio> fica mudo mas continua tocando
    if (vol > 100 && !calado && a.srcObject && ctx && ctx.state === 'running') {
      try {
        if (!r) {
          const src = ctx.createMediaStreamSource(a.srcObject);
          const ganho = ctx.createGain();
          // limitador: aumenta quem fala baixo sem deixar o som estourar
          const limite = ctx.createDynamicsCompressor();
          limite.threshold.value = -6;
          limite.knee.value = 6;
          limite.ratio.value = 20;
          limite.attack.value = 0.003;
          limite.release.value = 0.25;
          src.connect(ganho).connect(limite).connect(ctx.destination);
          r = { src, ganho, limite, stream: a.srcObject };
          reforcos.set(a, r);
        }
        r.ganho.gain.value = vol / 100;
        a.volume = 1;
        a.muted = true;
        continue;
      } catch { desligarReforco(a); }
    }
    if (r) desligarReforco(a);
    a.volume = Math.max(0, Math.min(1, vol / 100));
    a.muted = calado;
  }
  for (const a of [...reforcos.keys()]) if (!a.isConnected) desligarReforco(a);
  for (const [chave, t] of tiles) if (chave.startsWith('s:') && !t.querySelector('.vol-tela').hidden) aplicarVolumeTela(t);
  if (redesenharMarcas) atualizarMarcasVolume();
}
function desligarReforco(a) {
  const r = reforcos.get(a);
  if (!r) return;
  try { r.src.disconnect(); r.ganho.disconnect(); r.limite.disconnect(); } catch { /* ok */ }
  reforcos.delete(a);
}
// o navegador só libera o amplificador depois de um clique na página
document.addEventListener('pointerdown', () => setTimeout(() => aplicarVolumesUsuarios(), 50), { once: true });

function mudarVolumeUsuario(nome, valor) {
  guardar.set('vol-user:' + nome, String(Math.round(valor)));
  if (valor > 0 && usuarioCalado(nome)) guardar.set('mudo-user:' + nome, 'nao');
  aplicarVolumesUsuarios(true);
}
function alternarCalarUsuario(nome) {
  guardar.set('mudo-user:' + nome, usuarioCalado(nome) ? 'nao' : 'sim');
  aplicarVolumesUsuarios(true);
}

// Controle com a barrinha (usado no cartão da pessoa e no painel "Volume da galera")
function controleVolumeUsuario(nome, compacto) {
  const caixa = document.createElement('div');
  caixa.className = 'cartao-u-volume' + (compacto ? ' compacto' : '');
  caixa.dataset.nome = nome;
  if (!compacto) caixa.append(textoSpan('Volume da voz (só para você)', 'sub'));
  const linha = document.createElement('div');
  linha.className = 'linha-volume';
  const bt = botaoIcone('volume-2', '', 'bt-icone', 'Silenciar só para mim');
  const faixa = document.createElement('input');
  faixa.type = 'range';
  faixa.min = 0;
  faixa.max = 200;
  faixa.step = 5;
  faixa.setAttribute('list', 'marcas-volume');
  const valor = textoSpan('', 'valor');
  const normal = botaoIcone('rotate-ccw', '', 'bt-icone normal', 'Voltar ao normal (100%)');
  const atualizar = () => {
    const calado = usuarioCalado(nome);
    const v = volumeUsuario(nome);
    faixa.value = v;
    faixa.style.setProperty('--p', (v / 200) * 100 + '%');
    valor.textContent = calado ? 'mudo' : v + '%';
    caixa.classList.toggle('calado', calado);
    trocarIcone(bt, calado || v === 0 ? 'volume-x' : v < 60 ? 'volume-1' : 'volume-2');
    normal.style.visibility = calado || v !== 100 ? 'visible' : 'hidden';
  };
  faixa.oninput = () => { mudarVolumeUsuario(nome, Number(faixa.value)); atualizar(); };
  bt.onclick = (ev) => { ev.stopPropagation(); alternarCalarUsuario(nome); atualizar(); };
  normal.onclick = (ev) => {
    ev.stopPropagation();
    guardar.set('mudo-user:' + nome, 'nao');
    mudarVolumeUsuario(nome, 100);
    atualizar();
  };
  for (const el of [faixa, caixa]) el.addEventListener('click', (ev) => ev.stopPropagation());
  atualizar();
  linha.append(bt, faixa, valor, normal);
  caixa.append(linha);
  if (!compacto) caixa.append(textoSpan('100% é o normal. Os outros continuam ouvindo como sempre.', 'dica-vol'));
  return caixa;
}

// Marquinha ao lado do nome de quem você abaixou, aumentou ou silenciou
function marcaVolume(u) {
  if (!u || u.id === eu || !canalVoz || u.voz !== canalVoz || !volumeMexido(u.nome)) return null;
  const m = document.createElement('span');
  m.className = 'marca-vol';
  m.title = 'Você mudou o volume desta pessoa (só para você)';
  if (usuarioCalado(u.nome) || volumeUsuario(u.nome) === 0) m.append(icone('volume-x'), document.createTextNode('mudo'));
  else m.append(icone(volumeUsuario(u.nome) < 100 ? 'volume-1' : 'volume-2'), document.createTextNode(volumeUsuario(u.nome) + '%'));
  return m;
}
let marcasPendentes = false;
function atualizarMarcasVolume() {
  if (marcasPendentes) return;
  marcasPendentes = true;
  requestAnimationFrame(() => {
    marcasPendentes = false;
    redesenharMarcasVolume();
  });
}
function redesenharMarcasVolume() {
  if (window.desenharCanais) desenharCanais();
  if (window.desenharMembros) desenharMembros();
  for (const t of tiles.values()) {
    if (!t.classList || !t.classList.contains('tile') || t.classList.contains('tela')) continue;
    const marca = t.querySelector('.rotulo .marca-vol');
    if (marca) marca.remove();
    const u = usuarios.find((x) => x.id === t.dataset.id);
    const m = marcaVolume(u);
    if (m) t.querySelector('.rotulo').append(m);
  }
}

// ----- Painel "Volume da galera" -----
const quemNaCall = () => usuarios.filter((u) => u.voz && u.voz === canalVoz && u.id !== eu).map((u) => u.id).sort().join(',');
let assinaturaVolumes = '';
function desenharPainelVolumes() {
  const lista = $('#lista-volumes');
  assinaturaVolumes = quemNaCall();
  lista.replaceChildren();
  const outros = usuarios.filter((u) => u.voz && u.voz === canalVoz && u.id !== eu).sort((a, b) => a.nome.localeCompare(b.nome));
  if (!outros.length) {
    lista.append(textoSpan('Ninguém mais na call ainda.', 'sub vazio-vol'));
    return;
  }
  for (const u of outros) {
    const item = document.createElement('div');
    item.className = 'item-volume';
    const nome = document.createElement('div');
    nome.className = 'item-volume-nome';
    nome.append(elAvatar(u.nome, 24), textoSpan(u.nome));
    item.append(nome, controleVolumeUsuario(u.nome, true));
    lista.append(item);
  }
}
$('#bt-volumes').onclick = (e) => {
  e.stopPropagation();
  const p = $('#painel-volumes');
  $('#painel-soundboard').hidden = true;
  p.hidden = !p.hidden;
  if (!p.hidden) {
    desenharPainelVolumes();
    const r = $('#painel-voz').getBoundingClientRect();
    p.style.left = r.left + 8 + 'px';
    p.style.bottom = innerHeight - r.top + 8 + 'px';
  }
};
$('#painel-volumes').addEventListener('click', (ev) => ev.stopPropagation());
document.addEventListener('click', () => { $('#painel-volumes').hidden = true; });

// ================= Indicador de quem está falando =================
const analisadores = new Map(); // streamId -> { an, src, idUsuario, dados, ultimo }
function monitorarFala(idUsuario, stream) {
  if (!stream || !stream.getAudioTracks().length || analisadores.has(stream.id)) return;
  try {
    const ctx = ctxAudio();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    src.connect(an);
    analisadores.set(stream.id, { an, src, idUsuario, dados: new Uint8Array(an.fftSize), ultimo: 0 });
    timerFala ||= setTimeout(loopFala, 100);
  } catch (e) {
    console.warn('Sem indicador de fala:', e);
  }
}
let falandoAgora = new Set();
let timerFala = 0, ultimaFala = '', voltasFala = 0;
// 10 vezes por segundo já parece instantâneo, e não obriga o celular a redesenhar a tela sem parar
function loopFala() {
  timerFala = 0;
  if (!analisadores.size) return;
  timerFala = setTimeout(loopFala, document.hidden ? 600 : 100);
  if (document.hidden) return;
  const agora = performance.now();
  const falando = new Set();
  for (const a of analisadores.values()) {
    a.an.getByteTimeDomainData(a.dados);
    let max = 0;
    for (const x of a.dados) { const d = Math.abs(x - 128); if (d > max) max = d; }
    if (max > 10) a.ultimo = agora;
    if (agora - a.ultimo < 300) falando.add(a.idUsuario);
  }
  if (!micAtivo()) falando.delete(eu);
  falandoAgora = falando;
  // só mexe na tela quando alguém começa ou para de falar (e, por garantia, duas vezes por segundo)
  const quem = [...falando].sort().join();
  if (quem === ultimaFala && ++voltasFala < 5) return;
  ultimaFala = quem;
  voltasFala = 0;
  for (const [chave, el] of tiles) {
    if (chave.startsWith('u:')) el.classList.toggle('falando', falando.has(chave.slice(2)));
  }
  document.querySelectorAll('.av-vivo, .na-sala li').forEach((el) => el.classList.toggle('falando', falando.has(el.dataset.id)));
}
function pararAnalisadores() {
  for (const a of analisadores.values()) { try { a.src.disconnect(); } catch { /* ok */ } }
  analisadores.clear();
}

// ================= Puns de entrar e sair =================
const somLigado = () => guardar.get('sons') !== 'nao';
function tocarPum(tipo) {
  if (!somLigado() || surdo) return;
  if (info?.sonsProprios?.[tipo]) { // o dono colocou um som dele em public/sons
    const a = new Audio(`sons/${tipo}.mp3`);
    a.volume = 0.8;
    a.play().catch(() => Som.pumSintetizado(tipo));
  } else {
    Som.pumSintetizado(tipo);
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

// ================= Soundboard =================
(() => {
  const g = $('#grade-soundboard');
  for (const [chave, s] of Object.entries(Som.soundboard)) {
    const b = botaoIcone(s.icone, s.nome, 'som-bt');
    b.onclick = () => {
      if (!canalVoz) return;
      socket.emit('soundboard', chave);
      b.classList.add('tocando');
      setTimeout(() => b.classList.remove('tocando'), 600);
    };
    g.append(b);
  }
})();
$('#bt-soundboard').onclick = (e) => {
  e.stopPropagation();
  $('#painel-volumes').hidden = true;
  const p = $('#painel-soundboard');
  p.hidden = !p.hidden;
  if (!p.hidden) {
    const r = $('#painel-voz').getBoundingClientRect();
    p.style.left = r.left + 8 + 'px';
    p.style.bottom = innerHeight - r.top + 8 + 'px';
  }
};

// ================= Configurações de áudio e vídeo =================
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
  preencherConfigTela();
  $('#chk-ptt').checked = pttLigado();
  $('#bt-tecla-ptt').textContent = nomeTecla(teclaPtt());
  $('#dlg-config').showModal();
};
$('#chk-ptt').onchange = (e) => {
  guardar.set('ptt', e.target.checked ? 'sim' : 'nao');
  aplicarMic();
  atualizarPainel();
  acertarTeclaGlobal();
};
function nomeTecla(code) {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return { Space: 'Espaço', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', Backquote: '\'', CapsLock: 'Caps Lock' }[code] || code;
}
$('#bt-tecla-ptt').onclick = () => {
  const bt = $('#bt-tecla-ptt');
  bt.textContent = 'Aperte uma tecla...';
  const pegar = (e) => {
    e.preventDefault();
    if (e.code !== 'Escape') guardar.set('ptt-tecla', e.code);
    bt.textContent = nomeTecla(teclaPtt());
    window.removeEventListener('keydown', pegar, true);
    atualizarPainel();
    acertarTeclaGlobal();
  };
  window.addEventListener('keydown', pegar, true);
};

$('#sel-mic').onchange = (e) => {
  guardar.set('mic', e.target.value);
  if (micCru) naFilaMic(() => micCru && abrirDeNovo(filtroMic));
};

$('#sel-cam').onchange = async (e) => {
  guardar.set('cam', e.target.value);
  if (!camStream) return;
  try {
    const novo = (await navigator.mediaDevices.getUserMedia({ video: restricoesCam() })).getVideoTracks()[0];
    trocarTrack(camStream, camStream.getVideoTracks()[0], novo);
    desenharVideos();
  } catch (err) {
    aviso({ texto: 'Não consegui trocar a câmera.', icone: 'video-off' });
  }
};

document.documentElement.classList.toggle('sem-tela', !temTela);
if (!temTela) $('#bt-tela').classList.add('sem-suporte');
