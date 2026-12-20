'use strict';
// Central dos jogos: abre o jogo certo na área de vídeo da call, toca a trilha sonora,
// mostra as câmeras em miniatura e repassa as mensagens do servidor para o jogo.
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
    atualizarMiniCams();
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
$('#bt-jogo-fechar').onclick = () => {
  if (confirm('Fechar o jogo para todo mundo da sala?')) socket.emit('jogo-fechar');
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

// ---------- Câmeras em miniatura ----------
const miniCamsLigadas = () => guardar.get('mini-cams') !== 'nao';
function atualizarMiniCams() {
  const caixa = $('#mini-cams');
  const lista = $('#mini-cams-lista');
  $('#bt-mini-cams').classList.toggle('ligado', miniCamsLigadas());
  if (!jogoAtual || !miniCamsLigadas()) { caixa.hidden = true; return; }
  const cams = window.camerasDaSala ? camerasDaSala() : [];
  // sem ninguém com câmera, a caixinha some para não atrapalhar o jogo
  caixa.hidden = !cams.length;
  const existentes = new Map([...lista.querySelectorAll('.mini-cam')].map((el) => [el.dataset.id, el]));
  const ids = new Set();
  for (const c of cams) {
    ids.add(c.id);
    let el = existentes.get(c.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'mini-cam';
      el.dataset.id = c.id;
      const v = document.createElement('video');
      v.autoplay = true;
      v.muted = true;
      v.playsInline = true;
      el.append(v, textoSpan(''));
      lista.append(el);
    }
    const v = el.querySelector('video');
    if (v.srcObject !== c.stream) { v.srcObject = c.stream; v.play().catch(() => {}); }
    v.classList.toggle('espelho', c.souEu);
    el.querySelector('span').textContent = c.souEu ? 'Você' : c.nome;
  }
  for (const [id, el] of existentes) if (!ids.has(id)) { el.querySelector('video').srcObject = null; el.remove(); }
  if (cams.length) posicionarMiniCams();
}
$('#bt-mini-cams').onclick = () => {
  guardar.set('mini-cams', miniCamsLigadas() ? 'nao' : 'sim');
  atualizarMiniCams();
  if (miniCamsLigadas() && !(window.camerasDaSala && camerasDaSala().length)) {
    aviso({ texto: 'Ninguém está com a câmera ligada agora. Quando alguém ligar, ela aparece aqui em miniatura.', icone: 'video-off' });
  }
};
function posicionarMiniCams() {
  const caixa = $('#mini-cams');
  let pos = null;
  try { pos = JSON.parse(guardar.get('mini-cams-pos')); } catch { pos = null; }
  if (!pos) return;
  const area = $('#area-jogo').getBoundingClientRect();
  const x = Math.max(4, Math.min(area.width - caixa.offsetWidth - 4, pos.x * area.width));
  const y = Math.max(50, Math.min(area.height - caixa.offsetHeight - 4, pos.y * area.height));
  caixa.style.left = x + 'px';
  caixa.style.top = y + 'px';
  caixa.style.bottom = 'auto';
}
(() => {
  const alca = $('#mini-cams .mini-cams-alca');
  let arrasto = null;
  alca.addEventListener('pointerdown', (e) => {
    const caixa = $('#mini-cams');
    const r = caixa.getBoundingClientRect();
    arrasto = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    alca.setPointerCapture(e.pointerId);
  });
  alca.addEventListener('pointermove', (e) => {
    if (!arrasto) return;
    const area = $('#area-jogo').getBoundingClientRect();
    const caixa = $('#mini-cams');
    const x = Math.max(4, Math.min(area.width - caixa.offsetWidth - 4, e.clientX - area.left - arrasto.dx));
    const y = Math.max(4, Math.min(area.height - caixa.offsetHeight - 4, e.clientY - area.top - arrasto.dy));
    caixa.style.left = x + 'px';
    caixa.style.top = y + 'px';
    caixa.style.bottom = 'auto';
  });
  alca.addEventListener('pointerup', () => {
    if (!arrasto) return;
    arrasto = null;
    const area = $('#area-jogo').getBoundingClientRect();
    const r = $('#mini-cams').getBoundingClientRect();
    guardar.set('mini-cams-pos', JSON.stringify({ x: (r.left - area.left) / area.width, y: (r.top - area.top) / area.height }));
  });
})();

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
