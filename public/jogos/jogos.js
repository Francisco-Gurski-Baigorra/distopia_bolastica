'use strict';
// Central dos jogos: abre o jogo certo na área de vídeo da call e repassa
// as mensagens do servidor para ele. Cada jogo se registra em MODULOS_JOGO.

window.MODULOS_JOGO = {};
let jogoAtual = null;     // { tipo, modulo }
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
    jogoAtual = { tipo: j.tipo, modulo };
    jogoEscondido = false;
    $('#jogo-titulo').textContent = modulo.titulo;
    const el = $('#jogo-conteudo');
    el.replaceChildren();
    el.className = 'jogo-conteudo jogo-' + j.tipo;
    modulo.montar(el);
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
}

function fecharJogoLocal() {
  if (jogoAtual) {
    try { if (jogoAtual.modulo.desmontar) jogoAtual.modulo.desmontar(); } catch (err) { console.error(err); }
  }
  jogoAtual = null;
  jogoEscondido = false;
  $('#jogo-conteudo').replaceChildren();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  mostrarAreaJogo();
}

$('#bt-jogos').onclick = () => {
  if (!canalVoz) return aviso('Entre numa sala de voz para jogar.');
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
  else $('#area-jogo').requestFullscreen().catch(() => aviso('Não deu para abrir em tela cheia.'));
};

// ---------- Ferramentas usadas pelos jogos ----------
function criarEl(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

// Imagem do avatar (foto de perfil ou letra colorida) pronta para desenhar no canvas
const cacheAvatares = new Map();
function imagemAvatar(nome) {
  const url = urlAvatar(nome) || '';
  const chave = nome + '|' + url;
  if (cacheAvatares.has(chave)) return cacheAvatares.get(chave);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const desenharLetra = () => {
    g.fillStyle = cor(nome).replace('65%)', '40%)');
    g.beginPath(); g.arc(64, 64, 64, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff';
    g.font = 'bold 64px Nunito, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText((String(nome).trim()[0] || '?').toUpperCase(), 64, 70);
  };
  desenharLetra();
  const item = { canvas: c, pronto: Promise.resolve(c) };
  if (url) {
    item.pronto = new Promise((ok) => {
      const img = new Image();
      img.onload = () => {
        g.clearRect(0, 0, 128, 128);
        g.save();
        g.beginPath(); g.arc(64, 64, 64, 0, Math.PI * 2); g.clip();
        g.drawImage(img, 0, 0, 128, 128);
        g.restore();
        ok(c);
      };
      img.onerror = () => ok(c);
      img.src = url;
    });
  }
  cacheAvatares.set(chave, item);
  return item;
}
