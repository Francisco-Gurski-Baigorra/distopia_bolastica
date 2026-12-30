'use strict';
// Bot de música: toca vídeos do YouTube sincronizados para toda a sala de voz.
// Cada pessoa controla o próprio volume.

let musica = null;          // estado vindo do servidor
let diferencaRelogio = 0;   // hora do servidor - hora deste computador
let yt = null;              // player do YouTube
let ytPronto = false;
let ytCarregadoId = null;   // item da fila carregado no player
let musicaAberta = guardar.get('musica-aberta') !== 'nao';

function registrarMusica(s) {
  s.on('musica', (m) => { if (m.canal === canalVoz) { musica = m; sincronizarMusica(); } });
  s.on('connect', acertarRelogio);
}
function musicaSaiuDaSala() { musica = null; }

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

// O player do YouTube é pesado (mais de 1 MB): só é baixado quando alguém coloca a primeira música
let pediuYouTube = false;
function carregarYouTube() {
  if (pediuYouTube) return;
  pediuYouTube = true;
  const s = document.createElement('script');
  s.src = 'https://www.youtube.com/iframe_api';
  s.onerror = () => { pediuYouTube = false; s.remove(); }; // sem internet: tenta de novo na próxima
  document.head.append(s);
}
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
  const calado = musicaMuda() || volumeMusica() === 0;
  trocarIcone($('#bt-musica-mudo'), calado ? 'volume-x' : 'volume-2');
  if (!ytPronto) return;
  yt.setVolume(volumeMusica());
  if (calado || (typeof surdo !== 'undefined' && surdo)) yt.mute(); else yt.unMute();
}

function posicaoMusica() {
  if (!musica || !musica.atual) return 0;
  return musica.tocando ? Math.max(0, (agoraServidor() - musica.inicio) / 1000) : musica.pausadoEm;
}

function sincronizarMusica() {
  const ativo = !!canalVoz;
  $('#painel-musica').hidden = !ativo;
  $('#musica-corpo').hidden = !musicaAberta;
  $('#musica-seta').classList.toggle('fechada', !musicaAberta);
  const atual = ativo && musica && musica.atual;
  $('#musica-vazio').hidden = !!atual;
  const tit = $('#musica-titulo');
  tit.replaceChildren();
  if (atual) tit.append(textoSpan(atual.titulo, 'nome'), textoSpan('colocada por ' + atual.quem, 'quem'));
  trocarIcone($('#bt-musica-play'), atual && !musica.tocando ? 'play' : 'pause');
  $('#bt-musica-play').disabled = $('#bt-musica-pular').disabled = !atual;

  const fila = $('#musica-fila');
  fila.replaceChildren();
  for (const m of (ativo && musica ? musica.fila : [])) {
    const li = document.createElement('li');
    li.append(textoSpan(m.titulo, 'nome'));
    const x = botaoIcone('x', '', '', 'Tirar da fila');
    x.onclick = () => socket.emit('musica-remover', m.id);
    li.append(x);
    fila.append(li);
  }

  if (atual) carregarYouTube();
  window.Cel?.atualizarFolha();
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
        if (!musica || !musica.tocando || yt.getPlayerState() === YT.PlayerState.PLAYING) return;
        $('#bt-musica-ativar').hidden = false;
        window.Cel?.musicaParada();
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
