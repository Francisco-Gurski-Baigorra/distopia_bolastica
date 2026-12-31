'use strict';
// Central dos jogos: abre o jogo certo na área de vídeo da call, toca a trilha sonora,
// coloca a câmera de cada um dentro da foto de perfil e repassa as mensagens do servidor para o jogo.
// Cada jogo se registra em MODULOS_JOGO com: titulo, icone, trilha, montar, atualizar,
// e opcionalmente evento, posRemota, avatares e desmontar.

window.MODULOS_JOGO = {};
let jogoAtual = null;     // { tipo, modulo, trilha }
let jogoEscondido = false;

const acaoJogo = (acao, dados) => socket && socket.emit('jogo-acao', acao, dados || {});

function registrarJogos(s) {
  s.on('jogo', (j) => {
    if (j.canal !== canalVoz) return;
    aplicarJogo(j);
  });
  s.on('jogo-evento', (e) => {
    if (e.canal !== canalVoz || !jogoAtual || !jogoAtual.modulo.evento) return;
    try { jogoAtual.modulo.evento(e.nome, e.dados); } catch (err) { console.error(err); }
  });
  s.on('kart-pos', (p) => {
    if (jogoAtual && jogoAtual.tipo === 'kart') jogoAtual.modulo.posRemota(p);
  });
}

function aplicarJogo(j) {
  if (!j.tipo) return fecharJogoLocal();
  if (!jogoAtual || jogoAtual.tipo !== j.tipo) {
    fecharJogoLocal();
    const modulo = MODULOS_JOGO[j.tipo];
    if (!modulo) return;
    jogoAtual = { tipo: j.tipo, modulo, trilha: modulo.trilha ? new Som.Trilha(modulo.trilha) : null };
    jogoEscondido = false;
    const titulo = $('#jogo-titulo');
    titulo.replaceChildren(icone(modulo.icone || 'gamepad-2'), document.createTextNode(modulo.titulo));
    const el = $('#jogo-conteudo');
    el.replaceChildren();
    el.className = 'jogo-conteudo jogo-' + j.tipo;
    modulo.montar(el);
    if (jogoAtual.trilha) jogoAtual.trilha.tocar();
    atualizarCamerasNosJogos();
  }
  mostrarAreaJogo();
  try { jogoAtual.modulo.atualizar(j.estado); } catch (err) { console.error(err); }
}

function mostrarAreaJogo() {
  const ativo = !!jogoAtual;
  $('#area-jogo').hidden = !ativo || jogoEscondido;
  $('#bt-jogo-voltar').hidden = !ativo || !jogoEscondido;
  $('.principal').classList.toggle('com-jogo', ativo && !jogoEscondido);
  $('#bt-jogos').classList.toggle('ligado', ativo);
  window.Cel?.mudouJogo(ativo && !jogoEscondido);
  atualizarBotaoTrilha();
}

function fecharJogoLocal() {
  if (jogoAtual) {
    try { if (jogoAtual.trilha) jogoAtual.trilha.parar(); } catch { /* ok */ }
    try { if (jogoAtual.modulo.desmontar) jogoAtual.modulo.desmontar(); } catch (err) { console.error(err); }
  }
  jogoAtual = null;
  jogoEscondido = false;
  $('#jogo-conteudo').replaceChildren();
  atualizarCamerasNosJogos(); // solta as câmeras que estavam nas fotos
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  mostrarAreaJogo();
}

// Fotos de perfil mudaram: os jogos redesenham as carinhas
function avataresMudaram() {
  cacheAvatares.clear();
  if (jogoAtual && jogoAtual.modulo.avatares) {
    try { jogoAtual.modulo.avatares(); } catch (err) { console.error(err); }
  }
}

$('#bt-jogos').onclick = () => {
  if (!canalVoz) return aviso({ texto: 'Entre numa sala de voz para jogar.', icone: 'gamepad-2' });
  if (jogoAtual) {
    jogoEscondido = false;
    return mostrarAreaJogo();
  }
  $('#dlg-jogos').showModal();
};
document.querySelectorAll('.cartao-jogo').forEach((b) => {
  b.onclick = () => {
    $('#dlg-jogos').close();
    socket.emit('jogo-abrir', b.dataset.jogo);
  };
});
$('#bt-jogo-fechar').onclick = async () => {
  if (await perguntar({ titulo: 'Fechar o jogo?', texto: 'Ele fecha para todo mundo da sala.', sim: 'Fechar', perigo: true })) socket.emit('jogo-fechar');
};
$('#bt-jogo-min').onclick = () => {
  jogoEscondido = true;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  mostrarAreaJogo();
};
$('#bt-jogo-voltar').onclick = () => {
  jogoEscondido = false;
  mostrarAreaJogo();
};
$('#bt-jogo-cheia').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else $('#area-jogo').requestFullscreen().catch(() => aviso({ texto: 'Não deu para abrir em tela cheia.', icone: 'maximize-2' }));
};

// ---------- Trilha sonora ----------
const trilhaLigada = () => guardar.get('trilha-ligada') !== 'nao';
function atualizarBotaoTrilha() {
  const bt = $('#bt-trilha');
  trocarIcone(bt, trilhaLigada() ? 'music' : 'volume-x');
  bt.classList.toggle('desligado', !trilhaLigada());
  bt.title = trilhaLigada() ? 'Desligar a trilha sonora' : 'Ligar a trilha sonora';
  $('#vol-trilha').value = guardar.get('vol-trilha') === null ? 45 : guardar.get('vol-trilha');
}
$('#bt-trilha').onclick = () => {
  guardar.set('trilha-ligada', trilhaLigada() ? 'nao' : 'sim');
  Som.aplicarVolumes();
  atualizarBotaoTrilha();
};
$('#vol-trilha').oninput = (e) => {
  guardar.set('vol-trilha', e.target.value);
  if (!trilhaLigada() && Number(e.target.value) > 0) guardar.set('trilha-ligada', 'sim');
  Som.aplicarVolumes();
  atualizarBotaoTrilha();
  const cfg = $('#vol-trilha-config');
  if (cfg) cfg.value = e.target.value;
};

// ---------- Câmera dentro da foto de perfil ----------
// Nos jogos, a foto de cada pessoa vira a câmera dela quando a câmera está ligada.
// Sem câmera, continua a foto (ou a letra). Cada pessoa tem um <video> escondido, e os
// quadros são copiados para as fotinhas (assim a mesma câmera aparece em vários lugares
// sem piscar quando o jogo redesenha a tela).
const camNasFotos = () => guardar.get('cam-nas-fotos') !== 'nao';
const camsJogo = new Map();   // nome (minúsculo) -> { id, nome, espelho, video }
const telasCam = new Set();   // <canvas> dentro das fotos (elAvatarJogo)
const fotosVivas = new Map(); // nome -> { canvas, versao } para quem desenha em canvas/3D
const chaveCam = (nome) => String(nome || '').trim().toLowerCase();

function atualizarCamerasNosJogos() {
  const bt = $('#bt-cam-fotos');
  if (bt) {
    bt.classList.toggle('ligado', camNasFotos());
    bt.title = camNasFotos() ? 'Câmeras nas fotos de perfil: ligadas (clique para mostrar só as fotos)' : 'Câmeras nas fotos de perfil: desligadas (clique para ligar)';
  }
  const lista = jogoAtual && camNasFotos() && window.camerasDaSala ? camerasDaSala() : [];
  const vistos = new Set();
  for (const c of lista) {
    const k = chaveCam(c.nome);
    vistos.add(k);
    let cam = camsJogo.get(k);
    if (!cam) {
      const v = document.createElement('video');
      v.muted = true;
      v.autoplay = true;
      v.playsInline = true;
      cam = { video: v };
      camsJogo.set(k, cam);
      // assim que chegar o primeiro quadro, já aparece (sem esperar o próximo ciclo)
      v.addEventListener('loadeddata', () => ligarLoopCam());
    }
    cam.id = c.id;
    cam.nome = c.nome;
    cam.espelho = c.espelho;
    if (cam.video.srcObject !== c.stream) cam.video.srcObject = c.stream;
    if (cam.video.paused) cam.video.play().catch(() => {});
  }
  for (const [k, cam] of camsJogo) {
    if (vistos.has(k)) continue;
    cam.video.srcObject = null;
    camsJogo.delete(k);
    fotosVivas.delete(k);
  }
  document.querySelectorAll('#area-jogo .av-vivo').forEach(sincronizarFotoViva);
  if (camsJogo.size) ligarLoopCam();
}
$('#bt-cam-fotos').onclick = () => {
  guardar.set('cam-nas-fotos', camNasFotos() ? 'nao' : 'sim');
  atualizarCamerasNosJogos();
  if (camNasFotos() && !(window.camerasDaSala && camerasDaSala().length)) {
    aviso({ texto: 'Ninguém está com a câmera ligada agora. Quando alguém ligar, ela aparece na foto de perfil da pessoa.', icone: 'video-off' });
  }
};

// Foto de perfil para os jogos: mostra a câmera por cima quando a pessoa está com ela ligada
function elAvatarJogo(nome, tamanho) {
  const el = elAvatar(nome, tamanho);
  el.classList.add('av-vivo');
  el.dataset.nome = nome;
  const u = usuarios.find((x) => x.nome === nome);
  if (u) el.dataset.id = u.id; // para a bolinha de "falando"
  sincronizarFotoViva(el);
  return el;
}
function sincronizarFotoViva(el) {
  const cam = camsJogo.get(chaveCam(el.dataset.nome));
  let tela = el.querySelector(':scope > canvas.av-cam');
  if (!cam) {
    if (tela) { telasCam.delete(tela); tela.remove(); }
    el.classList.remove('com-camera');
    return;
  }
  if (!tela) {
    tela = document.createElement('canvas');
    tela.className = 'av-cam';
    const lado = Math.round((parseFloat(el.style.width) || 40) * Math.min(2, window.devicePixelRatio || 1));
    tela.width = tela.height = Math.max(16, lado);
    el.append(tela);
  }
  tela.dataset.cam = chaveCam(cam.nome);
  telasCam.add(tela);
  el.classList.toggle('com-camera', desenharQuadroCam(tela, cam) || el.classList.contains('com-camera'));
  ligarLoopCam();
}

// Copia o quadro atual da câmera para um canvas quadrado (corta as sobras; a minha fica espelhada)
function desenharQuadroCam(tela, cam, redondo) {
  const v = cam.video;
  if (v.readyState < 2 || !v.videoWidth) return false;
  const g = tela.getContext('2d');
  const w = tela.width;
  const vw = v.videoWidth;
  const vh = v.videoHeight;
  const lado = Math.min(vw, vh);
  const sx = (vw - lado) / 2;
  const sy = (vh - lado) * 0.3; // câmera em pé: o rosto costuma ficar mais para cima
  g.save();
  g.clearRect(0, 0, w, w);
  if (redondo) { g.beginPath(); g.arc(w / 2, w / 2, w / 2, 0, Math.PI * 2); g.clip(); }
  if (cam.espelho) { g.translate(w, 0); g.scale(-1, 1); }
  g.drawImage(v, sx, sy, lado, lado, 0, 0, w, w);
  g.restore();
  return true;
}

// Imagem para desenhar em canvas ou no 3D (Fut, Kart): a câmera ao vivo, ou a foto
function imagemAvatarJogo(nome) {
  const k = chaveCam(nome);
  const cam = camsJogo.get(k);
  if (!cam) return imagemAvatar(nome);
  let viva = fotosVivas.get(k);
  if (!viva) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    c.getContext('2d').drawImage(imagemAvatar(nome).canvas, 0, 0); // até chegar o primeiro quadro
    viva = { canvas: c, versao: 0, pronto: Promise.resolve(c), viva: true, usada: 0 };
    fotosVivas.set(k, viva);
    ligarLoopCam();
  }
  viva.usada = performance.now();
  return viva;
}

// Um só ciclo copia os quadros (~20 por segundo) enquanto alguém está com câmera no jogo
let loopCam = 0;
let ultimoQuadroCam = 0;
function ligarLoopCam() {
  if (!loopCam && camsJogo.size) loopCam = requestAnimationFrame(passoCam);
}
function passoCam(t) {
  loopCam = 0;
  if (!jogoAtual || !camsJogo.size) { telasCam.clear(); return; }
  if (t - ultimoQuadroCam >= 48) {
    ultimoQuadroCam = t;
    for (const tela of telasCam) {
      if (!tela.isConnected) {
        // foto que saiu da tela: espera um pouco (o jogo pode estar montando a tela nova)
        tela._solta = tela._solta || t;
        if (t - tela._solta > 2000) telasCam.delete(tela);
        continue;
      }
      tela._solta = 0;
      if (tela.checkVisibility && !tela.checkVisibility()) continue; // escondida (ex.: lobby atrás da mesa)
      const cam = camsJogo.get(tela.dataset.cam);
      if (cam && desenharQuadroCam(tela, cam)) tela.parentElement.classList.add('com-camera');
    }
    for (const [k, viva] of fotosVivas) {
      if (t - viva.usada > 3000) { fotosVivas.delete(k); continue; }
      const cam = camsJogo.get(k);
      if (cam && desenharQuadroCam(viva.canvas, cam, true)) viva.versao++;
    }
  }
  if (telasCam.size || fotosVivas.size) loopCam = requestAnimationFrame(passoCam);
}

// ---------- Ferramentas usadas pelos jogos ----------
function criarEl(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

// Imagem do avatar (foto de perfil ou letra colorida) pronta para desenhar no canvas.
// Quando a foto muda, o endereço muda junto e uma imagem nova é criada.
const cacheAvatares = new Map();
function imagemAvatar(nome, corFundo) {
  const url = urlAvatar(nome) || '';
  const chave = nome + '|' + url + '|' + (corFundo || '');
  if (cacheAvatares.has(chave)) return cacheAvatares.get(chave);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = corFundo || cor(nome).replace('72%)', '42%)');
  g.beginPath(); g.arc(64, 64, 64, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff';
  g.font = '700 64px Fredoka, Nunito, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText((String(nome).trim()[0] || '?').toUpperCase(), 64, 70);
  const item = { canvas: c, versao: 0, pronto: Promise.resolve(c) };
  if (url) {
    item.pronto = new Promise((ok) => {
      const img = new Image();
      img.onload = () => {
        g.clearRect(0, 0, 128, 128);
        g.save();
        g.beginPath(); g.arc(64, 64, 64, 0, Math.PI * 2); g.clip();
        g.drawImage(img, 0, 0, 128, 128);
        g.restore();
        item.versao++;
        ok(c);
      };
      img.onerror = () => ok(c);
      img.src = url;
    });
  }
  cacheAvatares.set(chave, item);
  return item;
}

// Carinha de robô para os bots do kart
const cacheBots = new Map();
function imagemBot(nome, corHex) {
  if (cacheBots.has(nome)) return cacheBots.get(nome);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = corHex;
  g.beginPath(); g.arc(64, 64, 64, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#1b1320';
  g.beginPath(); g.roundRect(26, 36, 76, 56, 16); g.fill();
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(48, 62, 9, 0, Math.PI * 2); g.arc(80, 62, 9, 0, Math.PI * 2); g.fill();
  g.fillStyle = corHex;
  g.fillRect(50, 80, 28, 5);
  g.fillStyle = '#1b1320';
  g.fillRect(61, 14, 6, 22);
  g.beginPath(); g.arc(64, 14, 7, 0, Math.PI * 2); g.fill();
  const item = { canvas: c, versao: 0, pronto: Promise.resolve(c) };
  cacheBots.set(nome, item);
  return item;
}
