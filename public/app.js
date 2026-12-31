'use strict';
// Distopia Bolastica — núcleo do aplicativo: login, canais, chat, perfil, horas e configurações.
// A parte de voz/vídeo fica em voz.js, o bot de música em musica.js e os sons em sons.js.

const $ = (s) => document.querySelector(s);
const guardar = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignora */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignora */ } },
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
let respondendo = null; // { id, autor, trecho }
let conectadoAntes = false;

// ================= Contas e login =================
// O navegador guarda só um "token" de sessão (não a senha). Com ele, a pessoa entra direto.
const CHAVE_SESSAO = 'sessao';

function modoLogin(modo, manterMensagens) {
  document.querySelectorAll('#tela-login .form-conta').forEach((f) => (f.hidden = f.dataset.modo !== modo));
  if (!manterMensagens) {
    $('#erro-login').textContent = '';
    $('#ok-login').textContent = '';
  }
  const primeiro = document.querySelector(`#tela-login .form-conta[data-modo="${modo}"] input`);
  if (primeiro && !primeiro.value) setTimeout(() => { if (document.activeElement?.tagName !== 'INPUT') primeiro.focus(); }, 30);
}
document.querySelectorAll('#tela-login [data-ir]').forEach((b) => {
  b.onclick = () => modoLogin(b.dataset.ir);
});
// botão de olho para mostrar a senha
document.querySelectorAll('.ver-senha').forEach((b) => {
  b.onclick = () => {
    const inp = b.parentElement.querySelector('input');
    const ver = inp.type === 'password';
    inp.type = ver ? 'text' : 'password';
    trocarIcone(b, ver ? 'eye-off' : 'eye');
    b.title = ver ? 'Esconder a senha' : 'Mostrar a senha';
  };
});

async function apiConta(rota, corpo) {
  let r;
  try {
    r = await fetch('/api/contas/' + rota, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  } catch {
    throw new Error('Não consegui falar com o servidor. Confira a internet.');
  }
  let d = {};
  try { d = await r.json(); } catch { /* resposta sem corpo */ }
  if (!r.ok || d.erro) {
    const e = new Error(d.erro || 'Algo deu errado. Tente de novo.');
    e.campo = d.campo;
    throw e;
  }
  return d;
}

async function enviarFormConta(form, fazer) {
  $('#erro-login').textContent = '';
  $('#ok-login').textContent = '';
  const campos = form.querySelectorAll('button, input');
  campos.forEach((el) => (el.disabled = true));
  try {
    await fazer();
  } catch (e) {
    $('#erro-login').textContent = e.message;
    const el = e.campo && form.querySelector(`[data-campo="${e.campo}"]`);
    campos.forEach((c) => (c.disabled = false));
    if (el) { el.focus(); el.select && el.select(); }
    return;
  }
  campos.forEach((el) => (el.disabled = false));
}

function entrarComToken(token) {
  guardar.set(CHAVE_SESSAO, token);
  conectar(token);
}

$('#in-usuario').value = guardar.get('usuario') || '';
$('#form-entrar').addEventListener('submit', (ev) => {
  ev.preventDefault();
  Som.contexto(); // libera o áudio com o clique
  enviarFormConta(ev.target, async () => {
    const usuario = $('#in-usuario').value.trim();
    const d = await apiConta('entrar', { usuario, senha: $('#in-senha').value });
    guardar.set('usuario', d.usuario);
    $('#in-senha').value = '';
    entrarComToken(d.token);
  });
});
$('#form-cadastrar').addEventListener('submit', (ev) => {
  ev.preventDefault();
  Som.contexto();
  enviarFormConta(ev.target, async () => {
    if ($('#cad-senha').value !== $('#cad-senha2').value) {
      const e = new Error('As duas senhas não estão iguais.');
      e.campo = 'senha';
      throw e;
    }
    const d = await apiConta('cadastrar', { usuario: $('#cad-usuario').value.trim(), senha: $('#cad-senha').value });
    guardar.set('usuario', d.usuario);
    $('#in-usuario').value = d.usuario;
    ['#cad-senha', '#cad-senha2'].forEach((id) => ($(id).value = ''));
    entrarComToken(d.token);
  });
});
$('#bt-outra-conta').onclick = () => sairDaConta(false);
$('#bt-usar-aqui').onclick = () => {
  const t = guardar.get(CHAVE_SESSAO);
  if (t) conectar(t);
  else modoLogin('entrar');
};

function mostrarTelaLogin(modo, erro) {
  if (window.sairVoz && canalVoz) { try { sairVoz(); } catch { /* ok */ } }
  if (window.fecharJogoLocal) { try { fecharJogoLocal(); } catch { /* ok */ } }
  $('#app').hidden = true;
  $('#tela-login').hidden = false;
  document.documentElement.classList.remove('dentro');
  modoLogin(modo);
  if (erro) $('#erro-login').textContent = erro;
}

// sai da conta neste navegador (apaga a sessão no servidor também)
async function sairDaConta(avisarServidor = true) {
  const token = guardar.get(CHAVE_SESSAO);
  guardar.del(CHAVE_SESSAO);
  if (socket) { socket.removeAllListeners(); socket.disconnect(); socket = null; }
  conectadoAntes = false;
  if (avisarServidor && token) { try { await apiConta('sair', { token }); } catch { /* tudo bem */ } }
  mostrarTelaLogin('entrar');
}

let versaoPagina = null; // a versão desta página (o servidor avisa ao conectar)
function conectar(token) {
  modoLogin('conectando');
  if (socket) { socket.removeAllListeners(); socket.disconnect(); }
  socket = io({ auth: { token, recarrega: true, celular: soDedo } });
  if (window.registrarJogos) registrarJogos(socket);

  socket.on('connect_error', (err) => {
    if (err.message === 'sessao-invalida') {
      guardar.del(CHAVE_SESSAO);
      socket.disconnect();
      mostrarTelaLogin('entrar', conectadoAntes ? 'Sua sessão acabou. Entre de novo.' : '');
      conectadoAntes = false;
    } else if (!$('#tela-login').hidden) {
      $('#erro-login').textContent = 'Não consegui falar com o servidor. Tentando de novo…';
    }
  });
  socket.on('conta-em-outro-lugar', () => {
    socket.removeAllListeners();
    mostrarTelaLogin('outro-lugar');
  });
  socket.on('sessao-encerrada', () => {
    guardar.del(CHAVE_SESSAO);
    socket.removeAllListeners();
    conectadoAntes = false;
    mostrarTelaLogin('entrar', 'A senha da sua conta foi trocada. Entre de novo.');
  });

  socket.on('inicio', (d) => {
    // o servidor foi atualizado enquanto esta página estava aberta: carrega a versão nova
    if (versaoPagina && d.versao && d.versao !== versaoPagina) {
      try { sessionStorage.setItem('atualizou', 'sim'); } catch { /* ok */ }
      socket.disconnect();
      location.reload();
      return;
    }
    versaoPagina = d.versao;
    info = d;
    eu = d.eu;
    iceServers = d.iceServers;
    meuNome = d.meuNome;
    const nome = meuNome;
    document.querySelectorAll('.nome-servidor').forEach((el) => (el.textContent = d.nome));
    avatares = d.avatares || {};
    figurinhas = d.figurinhas || [];
    desenharFigurinhas();
    preencherAvatar($('#eu-avatar'), nome);
    window.Cel?.fotoMudou();
    for (const k of Object.keys(historico)) delete historico[k];
    Object.assign(historico, d.historico);
    $('#erro-login').textContent = '';
    $('#tela-login').hidden = true;
    $('#app').hidden = false;
    document.documentElement.classList.add('dentro');
    $('#eu-nome').textContent = nome;
    const existe = d.canaisTexto.some((c) => c.id === canalTexto);
    abrirTexto(existe ? canalTexto : d.canaisTexto[0].id);
    atualizarTitulo();
    if (conectadoAntes && window.reconectarVoz) reconectarVoz();
    conectadoAntes = true;
    let atualizou = null;
    try { atualizou = sessionStorage.getItem('atualizou'); sessionStorage.removeItem('atualizou'); } catch { /* ok */ }
    if (window.conferirPrograma) conferirPrograma(d.programa);
    if (atualizou) aviso({ texto: 'O Distopia foi atualizado. Se você estava numa call, é só entrar na sala de novo.', icone: 'rocket', dur: 9000 });
  });

  socket.on('usuarios', (lista) => {
    usuarios = lista;
    if (window.somDeQuemEntrouOuSaiu) somDeQuemEntrouOuSaiu();
    desenharCanais();
    desenharMembros();
    if (window.desenharVideos) desenharVideos();
    atualizarStatusEu();
  });

  socket.on('mensagem', ({ canal, m }) => receberMensagem(canal, m));
  socket.on('mensagem-editada', ({ canal, id, texto }) => {
    const m = (historico[canal] || []).find((x) => x.id === id);
    if (!m) return;
    m.texto = texto || undefined;
    m.editado = true;
    if (canal === canalTexto) redesenharMensagem(m);
  });
  socket.on('mensagem-apagada', ({ canal, id }) => {
    const lista = historico[canal] || [];
    const i = lista.findIndex((x) => x.id === id);
    if (i >= 0) lista.splice(i, 1);
    if (canal === canalTexto) abrirTexto(canal, true);
  });
  socket.on('digitando', ({ canal, nome: quem }) => marcarDigitando(canal, quem));

  socket.on('canais', (d) => {
    info.canaisTexto = d.canaisTexto;
    info.canaisVoz = d.canaisVoz;
    const atual = info.canaisTexto.find((c) => c.id === canalTexto);
    if (atual) $('#chat-nome').textContent = atual.nome;
    desenharCanais();
    if (window.atualizarPainel) atualizarPainel();
  });

  socket.on('avatares', (a) => {
    avatares = a || {};
    preencherAvatar($('#eu-avatar'), meuNome);
    window.Cel?.fotoMudou();
    if ($('#dlg-perfil').open) preencherAvatar($('#perfil-preview'), meuNome);
    abrirTexto(canalTexto, true);
    desenharMembros();
    desenharCanais();
    if (window.desenharVideos) desenharVideos();
    if (window.avataresMudaram) avataresMudaram(); // os jogos atualizam as carinhas
  });

  socket.on('figurinhas', (lista) => {
    figurinhas = lista || [];
    desenharFigurinhas();
  });
  socket.on('aviso', (t) => aviso(t));

  if (window.registrarVoz) registrarVoz(socket);
  if (window.registrarMusica) registrarMusica(socket);

  socket.on('disconnect', (motivo) => {
    if (window.quedaDeConexao) quedaDeConexao();
    if (motivo !== 'io client disconnect') aviso({ texto: 'Reconectando ao servidor…', icone: 'radio' });
  });
}

// ================= Canais =================
function desenharCanais() {
  if (!info) return;
  const lt = $('#lista-texto');
  lt.replaceChildren();
  for (const c of info.canaisTexto) {
    const li = document.createElement('li');
    li.className = 'canal' + (c.id === canalTexto ? ' ativo' : '') + (naoLidas[c.id] ? ' nao-lido' : '');
    li.append(icone('hash', 'ic-canal'), textoSpan(c.nome, 'nome'));
    if (naoLidas[c.id]) li.append(textoSpan(String(naoLidas[c.id]), 'contador'));
    li.append(botaoLapis(c));
    li.dataset.canal = c.id;
    li.onclick = () => { abrirTexto(c.id); window.Cel?.ir('chat'); };
    lt.append(li);
  }
  const lv = $('#lista-voz');
  lv.replaceChildren();
  for (const c of info.canaisVoz) {
    const li = document.createElement('li');
    const titulo = document.createElement('div');
    titulo.className = 'canal' + (c.id === canalVoz ? ' ativo' : '');
    titulo.append(icone('volume-2', 'ic-canal'), textoSpan(c.nome, 'nome'), botaoLapis(c));
    titulo.title = 'Entrar na sala de voz';
    titulo.dataset.canal = c.id;
    titulo.onclick = () => { if (canalVoz === c.id) window.Cel?.ir('call'); else if (window.entrarVoz) entrarVoz(c.id); };
    const ul = document.createElement('ul');
    ul.className = 'na-sala';
    for (const u of usuarios.filter((x) => x.voz === c.id)) {
      const i = document.createElement('li');
      i.dataset.id = u.id;
      i.append(elAvatar(u.nome, 20), textoSpan(u.nome, 'nome'), iconesEstado(u));
      i.onclick = (ev) => { ev.stopPropagation(); abrirCartao(u.nome, i); };
      ul.append(i);
    }
    li.append(titulo, ul);
    lv.append(li);
  }
}

// Ícones pequenos ao lado do nome: microfone desligado, surdo, câmera, ao vivo
function iconesEstado(u) {
  const s = document.createElement('span');
  s.className = 'estado-icones';
  if (u.surdo) s.append(icone('headphone-off', 'vermelho'));
  else if (u.mudo) s.append(icone('mic-off', 'vermelho'));
  if (u.camId) s.append(icone('video'));
  if (u.celular) s.append(icone('smartphone', 'no-celular'));
  if (u.telaId) s.append(textoSpan('AO VIVO', 'ao-vivo'));
  const mv = window.marcaVolume ? marcaVolume(u) : null;
  if (mv) s.append(mv);
  return s;
}

function desenharMembros() {
  const emCall = usuarios.filter((u) => u.voz);
  $('#bloco-call').hidden = !emCall.length;
  $('#qtd-call').textContent = emCall.length;
  // No celular cada pessoa aparece uma vez só: quem está em call já está no bloco de cima
  const soltos = window.Cel?.ativo ? usuarios.filter((u) => !u.voz) : usuarios;
  $('#bloco-online').hidden = !soltos.length;
  $('#qtd-online').textContent = soltos.length;
  const preencher = (ul, lista, mostrarSala) => {
    ul.replaceChildren();
    for (const u of [...lista].sort((a, b) => a.nome.localeCompare(b.nome))) {
      const li = document.createElement('li');
      const bol = elAvatar(u.nome, 32);
      bol.classList.add('com-bolinha');
      const textos = document.createElement('span');
      textos.className = 'textos';
      const nome = textoSpan(u.nome, 'nome');
      nome.style.color = cor(u.nome);
      textos.append(nome);
      if (mostrarSala && info) {
        const sala = info.canaisVoz.find((c) => c.id === u.voz);
        if (sala) textos.append(textoSpan(sala.nome, 'sub-nome'));
      }
      li.append(bol, textos);
      if (mostrarSala) li.append(iconesEstado(u));
      li.onclick = () => abrirCartao(u.nome, li);
      ul.append(li);
    }
  };
  preencher($('#lista-call'), emCall, true);
  preencher($('#lista-membros'), soltos, false);
}

function atualizarStatusEu() {
  const el = $('#eu-status');
  if (!el) return;
  const sala = canalVoz && info && info.canaisVoz.find((c) => c.id === canalVoz);
  el.textContent = sala ? 'Em call: ' + sala.nome : 'Online';
}

// ================= Chat =================
function abrirTexto(id, manterRolagem = false) {
  if (!info || !id) return;
  const mesmo = canalTexto === id;
  canalTexto = id;
  if (!window.Cel?.ativo || lendoChat() || !mesmo) naoLidas[id] = 0;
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
  atualizarDigitando();
  atualizarTitulo();
}

function receberMensagem(canal, m) {
  (historico[canal] ||= []).push(m);
  limparDigitando(canal, m.autor);
  const minha = m.autor === meuNome;
  const mencao = !minha && mencionaMe(m.texto);
  if (canal === canalTexto) {
    const box = $('#mensagens');
    const perto = box.scrollHeight - box.scrollTop - box.clientHeight < 140;
    const arr = historico[canal];
    box.append(elMensagem(m, arr[arr.length - 2]));
    if (perto || minha) box.scrollTop = box.scrollHeight;
    if (chatRecolhido && canalVoz) { naoLidasRecolhido++; aplicarRecolher(); }
    if (!lendoChat() && !minha) { naoLidas[canal] = (naoLidas[canal] || 0) + 1; if (window.Cel?.ativo) desenharCanais(); }
  } else if (!minha) {
    naoLidas[canal] = (naoLidas[canal] || 0) + 1;
    desenharCanais();
  }
  if (!minha) {
    if (mencao) {
      Som.tocar('mencao');
      notificar(m, canal);
    } else if (guardar.get('som-msg') !== 'nao' && (!lendoChat() || canal !== canalTexto)) {
      Som.tocar('mensagem');
    }
  }
  atualizarTitulo();
}

// o chat está mesmo na frente da pessoa? (no celular ele pode estar atrás da call ou da lista de canais)
const lendoChat = () => (window.Cel ? Cel.lendo() : !document.hidden);

function mencionaMe(texto) {
  if (!texto) return false;
  const eu_ = meuNome.toLowerCase().replace(/\s+/g, '');
  const achados = texto.toLowerCase().match(/@[\p{L}\p{N}_.-]+/gu) || [];
  return achados.some((m) => m === '@' + eu_ || m === '@todos' || m === '@everyone');
}

function elMensagem(m, anterior) {
  const agrupar = anterior && anterior.autor === m.autor && m.ts - anterior.ts < 5 * 60 * 1000 && !m.resposta;
  const d = document.createElement('div');
  d.className = 'msg' + (agrupar ? ' agrupada' : '');
  d.dataset.id = m.id;
  if (m.autor !== meuNome && mencionaMe(m.texto)) d.classList.add('me-mencionou');
  if (m.resposta) {
    const r = document.createElement('div');
    r.className = 'msg-resposta';
    r.append(icone('reply'), elAvatar(m.resposta.autor, 16), textoSpan(m.resposta.autor, 'resp-autor'), textoSpan(m.resposta.trecho, 'resp-trecho'));
    r.onclick = () => {
      const alvo = $('#mensagens').querySelector(`.msg[data-id="${CSS.escape(m.resposta.id)}"]`);
      if (alvo) { alvo.scrollIntoView({ behavior: 'smooth', block: 'center' }); alvo.classList.add('piscar'); setTimeout(() => alvo.classList.remove('piscar'), 1500); }
    };
    d.append(r);
  }
  if (!agrupar) {
    const av = elAvatar(m.autor, 40);
    av.classList.add('clicavel');
    av.onclick = () => abrirCartao(m.autor, av);
    d.append(av);
    const topo = document.createElement('div');
    topo.className = 'msg-topo';
    const autor = document.createElement('b');
    autor.textContent = m.autor;
    autor.style.color = cor(m.autor);
    autor.className = 'clicavel';
    autor.onclick = () => abrirCartao(m.autor, autor);
    const hora = document.createElement('time');
    hora.textContent = formatarHora(m.ts);
    topo.append(autor, hora);
    d.append(topo);
  }
  d.append(corpoMensagem(m));
  return d;
}
// Os botões de responder, editar e apagar só são criados quando o mouse passa na mensagem
// (com 300 mensagens na tela, criar todos de uma vez deixava o canal lento para abrir)
$('#mensagens').addEventListener('pointerover', (e) => {
  const el = e.pointerType !== 'touch' && e.target.closest('.msg');
  if (!el || el.querySelector(':scope > .msg-acoes')) return;
  const m = (historico[canalTexto] || []).find((x) => x.id === el.dataset.id);
  if (m) el.append(acoesMensagem(m));
});

function corpoMensagem(m) {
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
    return texto;
  }
  if (m.texto) {
    const p = document.createElement('div');
    p.className = 'msg-linhas';
    p.innerHTML = formatarTexto(m.texto);
    if (m.editado) p.append(textoSpan(' (editado)', 'editado'));
    texto.append(p);
  }
  if (m.img) {
    const img = document.createElement('img');
    img.className = 'msg-img';
    img.src = m.img;
    img.alt = 'imagem enviada';
    img.loading = 'lazy';
    img.onload = () => {
      const box = $('#mensagens');
      if (box.scrollHeight - box.scrollTop - box.clientHeight < 400) box.scrollTop = box.scrollHeight;
    };
    img.onclick = () => abrirVisualizador(m.img);
    texto.append(img);
  }
  return texto;
}

function acoesMensagem(m) {
  const barra = document.createElement('div');
  barra.className = 'msg-acoes';
  const responder = botaoIcone('reply', '', 'bt-icone', 'Responder');
  responder.onclick = () => comecarResposta(m);
  barra.append(responder);
  if (m.autor === meuNome) {
    if (!m.fig) {
      const editar = botaoIcone('pencil', '', 'bt-icone', 'Editar');
      editar.onclick = () => editarMensagem(m);
      barra.append(editar);
    }
    const apagar = botaoIcone('trash-2', '', 'bt-icone perigo-txt', 'Apagar');
    apagar.onclick = () => apagarMensagem(m);
    barra.append(apagar);
  }
  return barra;
}

async function apagarMensagem(m) {
  const canal = canalTexto;
  if (await perguntar({ titulo: 'Apagar esta mensagem?', texto: m.texto || (m.img ? 'A imagem some para todo mundo.' : ''), sim: 'Apagar', perigo: true })) socket.emit('apagar-mensagem', { canal, id: m.id });
}

function redesenharMensagem(m) {
  const el = $('#mensagens').querySelector(`.msg[data-id="${CSS.escape(m.id)}"]`);
  if (!el) return;
  el.querySelector('.msg-texto').replaceWith(corpoMensagem(m));
}

function editarMensagem(m) {
  const el = $('#mensagens').querySelector(`.msg[data-id="${CSS.escape(m.id)}"]`);
  if (!el) return;
  const corpo = el.querySelector('.msg-texto');
  const caixa = document.createElement('form');
  caixa.className = 'msg-editando';
  const inp = document.createElement('input');
  inp.value = m.texto || '';
  inp.maxLength = 2000;
  const dica = textoSpan('Enter salva · Esc cancela', 'sub');
  caixa.append(inp, dica);
  corpo.replaceWith(caixa);
  inp.focus();
  const cancelar = () => caixa.replaceWith(corpoMensagem(m));
  caixa.onsubmit = (ev) => {
    ev.preventDefault();
    const novo = inp.value.trim();
    if (novo !== (m.texto || '')) socket.emit('editar-mensagem', { canal: canalTexto, id: m.id, texto: novo });
    cancelar();
  };
  inp.onkeydown = (ev) => { if (ev.key === 'Escape') cancelar(); };
  inp.onblur = () => setTimeout(() => caixa.isConnected && cancelar(), 150);
}

function comecarResposta(m) {
  respondendo = { id: m.id, autor: m.autor };
  $('#resp-nome').textContent = m.autor;
  $('#resp-trecho').textContent = m.texto ? m.texto.slice(0, 60) : m.img ? '[imagem]' : '[figurinha]';
  $('#respondendo').hidden = false;
  $('#in-msg').focus();
}
function cancelarResposta() {
  respondendo = null;
  $('#respondendo').hidden = true;
}
$('#bt-cancelar-resp').onclick = cancelarResposta;

// ---------- Texto com formatação (negrito, itálico, links, spoiler, menções) ----------
function escaparHTML(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function formatarTexto(texto) {
  const guardados = [];
  const guardar_ = (html) => { guardados.push(html); return `\u0000${guardados.length - 1}\u0000`; };
  let h = escaparHTML(texto);
  h = h.replace(/```([\s\S]+?)```/g, (_, c) => guardar_('<pre><code>' + c.replace(/^\n/, '') + '</code></pre>'));
  h = h.replace(/`([^`\n]+)`/g, (_, c) => guardar_('<code>' + c + '</code>'));
  h = h.replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, (url) => guardar_(`<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`));
  h = h.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<i>$2</i>')
    .replace(/(^|[^\w])_([^_\n]+)_(?!\w)/g, '$1<i>$2</i>')
    .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
    .replace(/\|\|([^|\n]+)\|\|/g, '<span class="spoiler" title="Clique para ver">$1</span>');
  const eu_ = meuNome.toLowerCase().replace(/\s+/g, '');
  h = h.replace(/(^|\s)@([\p{L}\p{N}_.-]{1,32})/gu, (_, pre, nome) => {
    const minha = [eu_, 'todos', 'everyone'].includes(nome.toLowerCase());
    return `${pre}<span class="mencao${minha ? ' minha' : ''}">@${nome}</span>`;
  });
  h = h.replace(/\n/g, '<br>');
  return h.replace(/\u0000(\d+)\u0000/g, (_, i) => guardados[Number(i)]);
}
$('#mensagens').addEventListener('click', (e) => {
  const sp = e.target.closest('.spoiler');
  if (sp) sp.classList.add('revelado');
});

// ---------- Enviar mensagem ----------
$('#form-msg').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!$('#sugestoes-mencao').hidden && sugestaoAtual()) return escolherSugestao();
  const inp = $('#in-msg');
  const texto = inp.value.trim();
  if (!texto || !socket || !socket.connected) return;
  socket.emit('mensagem', { canal: canalTexto, texto, resposta: respondendo && respondendo.id });
  inp.value = '';
  cancelarResposta();
  esconderSugestoes();
});

// ---------- "Fulano está digitando..." ----------
let ultimoDigitandoEnviado = 0;
const digitandoAgora = new Map(); // "canal|nome" -> timeout
$('#in-msg').addEventListener('input', () => {
  atualizarSugestoesMencao();
  if (!$('#in-msg').value.trim() || !socket) return;
  if (Date.now() - ultimoDigitandoEnviado > 2500) {
    ultimoDigitandoEnviado = Date.now();
    socket.emit('digitando', canalTexto);
  }
});
function marcarDigitando(canal, quem) {
  const k = canal + '|' + quem;
  clearTimeout(digitandoAgora.get(k));
  digitandoAgora.set(k, setTimeout(() => { digitandoAgora.delete(k); atualizarDigitando(); }, 4000));
  atualizarDigitando();
}
function limparDigitando(canal, quem) {
  const k = canal + '|' + quem;
  clearTimeout(digitandoAgora.get(k));
  digitandoAgora.delete(k);
  atualizarDigitando();
}
function atualizarDigitando() {
  const nomes = [...digitandoAgora.keys()].filter((k) => k.startsWith(canalTexto + '|')).map((k) => k.split('|').slice(1).join('|'));
  const el = $('#digitando');
  el.replaceChildren();
  if (!nomes.length) return;
  const pontos = document.createElement('span');
  pontos.className = 'pontinhos';
  pontos.innerHTML = '<i></i><i></i><i></i>';
  const txt = nomes.length === 1 ? `${nomes[0]} está digitando...` : nomes.length < 4 ? `${nomes.join(', ')} estão digitando...` : 'Várias pessoas estão digitando...';
  el.append(pontos, textoSpan(txt));
}

// ---------- Sugestões de @menção ----------
const caixaSugestoes = document.createElement('div');
caixaSugestoes.id = 'sugestoes-mencao';
caixaSugestoes.className = 'sugestoes-mencao';
caixaSugestoes.hidden = true;
$('#form-msg').prepend(caixaSugestoes);
let sugestoes = [];
let sugestaoIdx = 0;
function palavraAtual() {
  const inp = $('#in-msg');
  const ate = inp.value.slice(0, inp.selectionStart);
  const m = /(^|\s)@([\p{L}\p{N}_.-]*)$/u.exec(ate);
  return m ? { termo: m[2], inicio: ate.length - m[2].length - 1 } : null;
}
function atualizarSugestoesMencao() {
  const p = palavraAtual();
  if (!p) return esconderSugestoes();
  const vistos = new Set();
  sugestoes = usuarios.map((u) => u.nome).concat(['todos'])
    .filter((n) => { const k = n.toLowerCase(); if (vistos.has(k)) return false; vistos.add(k); return true; })
    .filter((n) => n.toLowerCase().replace(/\s+/g, '').startsWith(p.termo.toLowerCase()) && n !== meuNome)
    .slice(0, 6);
  if (!sugestoes.length) return esconderSugestoes();
  sugestaoIdx = Math.min(sugestaoIdx, sugestoes.length - 1);
  caixaSugestoes.replaceChildren();
  sugestoes.forEach((n, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sugestao' + (i === sugestaoIdx ? ' ativa' : '');
    b.append(n === 'todos' ? icone('users') : elAvatar(n, 20), textoSpan(n === 'todos' ? '@todos (avisa todo mundo)' : n));
    b.onmousedown = (ev) => { ev.preventDefault(); sugestaoIdx = i; escolherSugestao(); };
    caixaSugestoes.append(b);
  });
  caixaSugestoes.hidden = false;
}
const sugestaoAtual = () => sugestoes[sugestaoIdx];
function escolherSugestao() {
  const p = palavraAtual();
  const nome = sugestaoAtual();
  if (!p || !nome) return esconderSugestoes();
  const inp = $('#in-msg');
  const antes = inp.value.slice(0, p.inicio);
  const depois = inp.value.slice(inp.selectionStart);
  const ins = '@' + nome.replace(/\s+/g, '') + ' ';
  inp.value = antes + ins + depois;
  inp.selectionStart = inp.selectionEnd = (antes + ins).length;
  esconderSugestoes();
}
// a caixa cresce com o texto (navegadores antigos não fazem isso sozinhos)
if (!CSS.supports('field-sizing', 'content')) {
  const inp = $('#in-msg');
  const ajustar = () => { inp.style.height = 'auto'; inp.style.height = inp.scrollHeight + 'px'; };
  inp.addEventListener('input', ajustar);
  $('#form-msg').addEventListener('submit', () => setTimeout(ajustar, 0));
}
function esconderSugestoes() { caixaSugestoes.hidden = true; sugestoes = []; sugestaoIdx = 0; }
$('#in-msg').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#form-msg').requestSubmit(); return; }
  if (caixaSugestoes.hidden) {
    if (e.key === 'Escape' && respondendo) cancelarResposta();
    if (e.key === 'ArrowUp' && !$('#in-msg').value) {
      const minhas = (historico[canalTexto] || []).filter((m) => m.autor === meuNome && m.texto && !m.fig);
      if (minhas.length) { e.preventDefault(); editarMensagem(minhas[minhas.length - 1]); }
    }
    return;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    sugestaoIdx = (sugestaoIdx + (e.key === 'ArrowDown' ? 1 : -1) + sugestoes.length) % sugestoes.length;
    atualizarSugestoesMencao();
  } else if (e.key === 'Tab') {
    e.preventDefault();
    escolherSugestao();
  } else if (e.key === 'Escape') {
    esconderSugestoes();
  }
});

// ---------- Imagens no chat (botão, colar e arrastar) ----------
async function prepararImagem(arq, maxLado = 1600) {
  if (arq.type === 'image/gif' && arq.size <= 2.6 * 1024 * 1024) {
    return new Promise((ok, erro) => {
      const r = new FileReader();
      r.onload = () => ok(r.result);
      r.onerror = erro;
      r.readAsDataURL(arq);
    });
  }
  const img = await createImageBitmap(arq);
  const escala = Math.min(1, maxLado / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * escala);
  c.height = Math.round(img.height * escala);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  let dados = c.toDataURL('image/webp', 0.85);
  if (!dados.startsWith('data:image/webp')) dados = c.toDataURL('image/jpeg', 0.85);
  return dados;
}
async function enviarImagem(arq) {
  if (!arq || !arq.type.startsWith('image/')) return aviso({ texto: 'Só dá para enviar imagens.', icone: 'image' });
  try {
    const dados = await prepararImagem(arq);
    const inp = $('#in-msg');
    socket.emit('mensagem', { canal: canalTexto, imagem: dados, texto: inp.value.trim(), resposta: respondendo && respondendo.id });
    inp.value = '';
    cancelarResposta();
  } catch (err) {
    aviso({ texto: 'Não consegui abrir essa imagem.', icone: 'triangle-alert' });
  }
}
$('#bt-anexo').onclick = () => $('#in-anexo').click();
$('#in-anexo').onchange = (e) => {
  const arq = e.target.files[0];
  e.target.value = '';
  if (arq) enviarImagem(arq);
};
$('#in-msg').addEventListener('paste', (e) => {
  const item = [...(e.clipboardData ? e.clipboardData.items : [])].find((i) => i.type.startsWith('image/'));
  if (!item) return;
  e.preventDefault();
  enviarImagem(item.getAsFile());
});
let contaArrasto = 0;
$('#chat').addEventListener('dragenter', (e) => {
  if (![...e.dataTransfer.types].includes('Files')) return;
  contaArrasto++;
  $('#soltar-imagem').hidden = false;
});
$('#chat').addEventListener('dragleave', () => { if (--contaArrasto <= 0) { contaArrasto = 0; $('#soltar-imagem').hidden = true; } });
$('#chat').addEventListener('dragover', (e) => e.preventDefault());
$('#chat').addEventListener('drop', (e) => {
  e.preventDefault();
  contaArrasto = 0;
  $('#soltar-imagem').hidden = true;
  const arq = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
  if (arq) enviarImagem(arq);
});

function abrirVisualizador(url) {
  $('#visualizador-img').src = url;
  $('#visualizador').hidden = false;
}
$('#visualizador').onclick = () => { $('#visualizador').hidden = true; };

// ---------- Não lidas, título da aba e notificações ----------
function atualizarTitulo() {
  const total = Object.values(naoLidas).reduce((a, b) => a + b, 0);
  const nome = info ? info.nome : 'Distopia Bolastica';
  document.title = total ? `(${total}) ${nome}` : nome;
  window.Cel?.contarNaoLidas(total);
  window.programa?.naoLidas(total);
}
document.addEventListener('visibilitychange', () => {
  if (canalTexto && lendoChat()) {
    naoLidas[canalTexto] = 0;
    desenharCanais();
    atualizarTitulo();
  }
});
function notificar(m, canal) {
  window.programa?.chamar(); // o ícone pisca na barra do Windows
  if (guardar.get('notificar') !== 'sim' || !document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  const c = info && info.canaisTexto.find((x) => x.id === canal);
  const titulo = `${m.autor} mencionou você${c ? ' em #' + c.nome : ''}`;
  const opcoes = { body: m.texto || '', icon: urlAvatar(m.autor) || '/logo.png' };
  try {
    const n = new Notification(titulo, opcoes);
    n.onclick = () => { if (window.programa) programa.frente(); else window.focus(); abrirPelaNotificacao(canal); n.close(); };
  } catch { // no celular o navegador só mostra por um "service worker" (avisos-sw.js)
    navigator.serviceWorker?.register('/avisos-sw.js').then(() => navigator.serviceWorker.ready)
      .then((r) => r.showNotification(titulo, { ...opcoes, tag: canal, data: canal })).catch(() => { /* sem notificação */ });
  }
}
function abrirPelaNotificacao(canal) {
  if (!info?.canaisTexto.some((x) => x.id === canal)) return;
  abrirTexto(canal);
  window.Cel?.ir('chat');
}
navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.abrirCanal) abrirPelaNotificacao(e.data.abrirCanal); });

// ---------- Diminuir o chat durante a call ----------
let chatRecolhido = guardar.get('chat-recolhido') === 'sim';
let naoLidasRecolhido = 0;
function aplicarRecolher() {
  const ativo = chatRecolhido && !!canalVoz && !window.Cel?.ativo;
  $('.principal').classList.toggle('chat-recolhido', ativo);
  const bt = $('#bt-recolher');
  bt.hidden = !canalVoz || !!window.Cel?.ativo;
  if (!ativo) naoLidasRecolhido = 0;
  bt.replaceChildren();
  if (ativo) {
    bt.append(icone(naoLidasRecolhido ? 'message-circle' : 'chevron-up'), document.createTextNode(naoLidasRecolhido ? ` ${naoLidasRecolhido} nova${naoLidasRecolhido > 1 ? 's' : ''}` : ' Mostrar chat'));
  } else {
    bt.append(icone('chevron-down'), document.createTextNode(' Diminuir chat'));
  }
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
  add.append(icone('plus'), textoSpan('Adicionar', 'mini-texto'));
  add.onclick = () => $('#in-fig').click();
  g.append(add);
  for (const f of [...figurinhas].reverse()) {
    const item = document.createElement('div');
    item.className = 'fig-item';
    item.dataset.fig = f.id;
    item.title = f.autor ? 'Adicionada por ' + f.autor : 'Figurinha do servidor';
    const img = document.createElement('img');
    img.src = f.url;
    img.alt = '';
    img.loading = 'lazy';
    item.append(img);
    item.onclick = () => enviarFigurinha(f.id);
    if (f.autor && f.autor === meuNome) {
      const x = botaoIcone('x', '', 'fig-apagar', 'Apagar esta figurinha');
      x.onclick = async (e) => {
        e.stopPropagation();
        if (await perguntar({ titulo: 'Apagar a figurinha?', texto: 'Ela some para todo mundo.', sim: 'Apagar', perigo: true })) socket.emit('apagar-figurinha', f.id);
      };
      item.append(x);
    }
    g.append(item);
  }
}
function enviarFigurinha(id) {
  if (!socket || !socket.connected) return;
  socket.emit('mensagem', { canal: canalTexto, figurinha: id, resposta: respondendo && respondendo.id });
  cancelarResposta();
  $('#painel-figs').hidden = true;
  if (!window.Cel?.ativo) $('#in-msg').focus();
}
$('#bt-figurinhas').onclick = (e) => {
  e.stopPropagation();
  $('#painel-figs').hidden = !$('#painel-figs').hidden;
};
$('#in-fig').onchange = async (e) => {
  const arq = e.target.files[0];
  e.target.value = '';
  if (!arq) return;
  try {
    socket.emit('nova-figurinha', await prepararImagem(arq, 320));
    aviso({ texto: 'Figurinha adicionada!', icone: 'sticker' });
  } catch (err) {
    aviso({ texto: 'Não consegui abrir essa imagem.', icone: 'triangle-alert' });
  }
};

// Fecha painéis flutuantes ao clicar fora ou apertar Esc
document.addEventListener('click', (e) => {
  if (!$('#painel-figs').hidden && !e.target.closest('#painel-figs') && !e.target.closest('#bt-figurinhas')) $('#painel-figs').hidden = true;
  if (!$('#painel-soundboard').hidden && !e.target.closest('#painel-soundboard') && !e.target.closest('#bt-soundboard')) $('#painel-soundboard').hidden = true;
  if (!$('#cartao-usuario').hidden && Date.now() - cartaoAbertoEm > 150 && !e.target.closest('#cartao-usuario')) $('#cartao-usuario').hidden = true;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  $('#painel-figs').hidden = true;
  $('#painel-soundboard').hidden = true;
  $('#painel-volumes').hidden = true;
  fecharPainelQualidade();
  $('#cartao-usuario').hidden = true;
  $('#visualizador').hidden = true;
});

// ================= Utilidades =================
function formatarHora(ts) {
  const d = new Date(ts);
  const hoje = new Date().toDateString() === d.toDateString();
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return hoje ? 'hoje às ' + hora : d.toLocaleDateString('pt-BR') + ' ' + hora;
}
function formatarDuracao(seg) {
  seg = Math.max(0, Math.round(seg || 0));
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  if (h) return `${h}h ${String(m).padStart(2, '0')}min`;
  if (m) return `${m}min`;
  return `${seg}s`;
}
function cor(texto) {
  let h = 0;
  for (const ch of String(texto)) h = (h * 31 + ch.codePointAt(0)) % 360;
  return `hsl(${h}, 70%, 72%)`;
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
  el.style.backgroundColor = url ? '' : cor(nome).replace('72%)', '38%)');
  el.textContent = url ? '' : (String(nome).trim().charAt(0) || '?');
}
function elAvatar(nome, tamanho) {
  const el = document.createElement('span');
  el.className = 'av av-' + tamanho;
  el.style.width = el.style.height = tamanho + 'px';
  el.style.fontSize = Math.round(tamanho * 0.43) + 'px';
  preencherAvatar(el, nome);
  return el;
}

// ---------- Avisos no canto ----------
function aviso(t) {
  const dados = typeof t === 'object' && t ? t : { texto: String(t) };
  const el = document.createElement('div');
  el.className = 'aviso';
  el.append(icone(dados.icone || 'info'), textoSpan(dados.texto));
  if (dados.acao) { el.classList.add('tocavel'); el.onclick = (e) => { e.stopPropagation(); el.remove(); dados.acao(); }; }
  $('#avisos').append(el);
  while ($('#avisos').children.length > 5) $('#avisos').firstChild.remove();
  const cel = window.Cel?.ativo; // tela pequena: menos avisos de uma vez, e eles saem antes da frente
  while (cel && $('#avisos').children.length > 2) $('#avisos').firstChild.remove();
  const dur = (dados.dur || (dados.texto.length > 80 ? 10000 : 5000)) * (cel && dados.texto.length < 60 ? 0.6 : 1);
  setTimeout(() => { el.classList.add('saindo'); setTimeout(() => el.remove(), 300); }, dur);
}

// ---------- Perguntas ----------
// No lugar das janelinhas do navegador, que congelam a página (e a de digitar nem existe no programa do PC).
// Devolve true (ou o texto digitado, se tiver "campo"), ou null se a pessoa desistir.
let fecharPergunta = null;
function perguntar({ titulo, texto = '', campo = null, sim = 'OK', perigo = false }) {
  fecharPergunta?.(null);
  const d = $('#dlg-pergunta'), inp = $('#pergunta-campo'), bt = $('#pergunta-sim');
  $('#pergunta-titulo').textContent = titulo;
  $('#pergunta-texto').textContent = texto.length > 140 ? texto.slice(0, 140) + '…' : texto;
  $('#pergunta-texto').hidden = !texto;
  inp.hidden = campo === null;
  inp.value = campo || '';
  bt.textContent = sim;
  bt.classList.toggle('perigo', perigo);
  return new Promise((ok) => {
    const terminar = (v) => {
      if (fecharPergunta !== terminar) return;
      fecharPergunta = null;
      d.close();
      ok(v);
    };
    fecharPergunta = terminar;
    d.querySelector('form').onsubmit = (e) => { e.preventDefault(); terminar(campo === null ? true : inp.value.trim() || null); };
    $('#pergunta-nao').onclick = () => terminar(null);
    d.onclose = () => { if (!d.open) terminar(null); }; // Esc, o "voltar" do celular ou um toque fora
    if (!d.open) d.showModal();
    if (campo === null) bt.focus(); else inp.select();
  });
}

// ================= Perfil, horas e ranking =================
let estatCache = { quando: 0, lista: [] };
function pedirEstatisticas(forcar) {
  return new Promise((ok) => {
    if (!forcar && Date.now() - estatCache.quando < 20000) return ok(estatCache.lista);
    socket.timeout(5000).emit('estatisticas', (err, r) => {
      if (!err && r) estatCache = { quando: Date.now(), lista: r.lista || [] };
      ok(estatCache.lista);
    });
  });
}
const NOMES_JOGOS = { palavras: 'Bola Detetive', bola: 'Fut dos Bola', kart: 'Bola Kart', truco: 'Truco Gaúcho' };
const somaVitorias = (r) => Object.values(r.vitorias || {}).reduce((a, b) => a + b, 0);
function registroDe(lista, nome) {
  return lista.find((r) => r.nome.toLowerCase() === nome.toLowerCase());
}

$('#bt-perfil').onclick = async () => {
  preencherAvatar($('#perfil-preview'), meuNome);
  $('#perfil-nome').textContent = meuNome;
  mostrarAba('perfil');
  $('#dlg-perfil').showModal();
  carregarConta();
  const lista = await pedirEstatisticas(true);
  desenharEstatisticas(registroDe(lista, meuNome));
  desenharRanking(lista);
};
function desenharEstatisticas(r) {
  const g = $('#perfil-estat');
  g.replaceChildren();
  r = r || { call: 0, jogando: 0, online: 0, mensagens: 0, vitorias: {} };
  $('#perfil-desde').textContent = r.desde ? 'No Distopia desde ' + new Date(r.desde).toLocaleDateString('pt-BR') : '';
  const itens = [
    ['headphones', 'Tempo em call', formatarDuracao(r.call)],
    ['gamepad-2', 'Tempo jogando', formatarDuracao(r.jogando)],
    ['clock', 'Tempo online', formatarDuracao(r.online)],
    ['message-square', 'Mensagens', String(r.mensagens || 0)],
    ['trophy', 'Vitórias', String(somaVitorias(r))],
  ];
  for (const [ic, rotulo, valor] of itens) {
    const c = document.createElement('div');
    c.className = 'estat';
    c.append(icone(ic), textoSpan(valor, 'estat-valor'), textoSpan(rotulo, 'estat-rotulo'));
    g.append(c);
  }
  const vit = Object.entries(r.vitorias || {}).filter(([, n]) => n);
  if (vit.length) {
    const lista = document.createElement('div');
    lista.className = 'estat-vitorias';
    vit.forEach(([jogo, n]) => lista.append(textoSpan(`${NOMES_JOGOS[jogo] || jogo}: ${n}`, 'chip')));
    g.append(lista);
  }
}
let ordemRanking = 'call';
function desenharRanking(lista) {
  const ol = $('#lista-ranking');
  ol.replaceChildren();
  const valor = (r) => (ordemRanking === 'vitorias' ? somaVitorias(r) : r[ordemRanking] || 0);
  const ordenada = [...lista].filter((r) => valor(r) > 0).sort((a, b) => valor(b) - valor(a));
  if (!ordenada.length) ol.append(textoSpan('Ninguém ainda. Bora entrar na call!', 'sub'));
  ordenada.forEach((r, i) => {
    const li = document.createElement('li');
    if (r.nome.toLowerCase() === meuNome.toLowerCase()) li.classList.add('sou-eu');
    const pos = document.createElement('span');
    pos.className = 'pos pos-' + (i + 1);
    if (i < 3) pos.append(icone(i === 0 ? 'crown' : 'medal'));
    else pos.textContent = i + 1 + 'º';
    const v = ordemRanking === 'call' || ordemRanking === 'jogando' ? formatarDuracao(valor(r)) : String(valor(r));
    li.append(pos, elAvatar(r.nome, 32), textoSpan(r.nome, 'nome'), textoSpan(v, 'valor'));
    ol.append(li);
  });
}
document.querySelectorAll('.ranking-opcoes .chip').forEach((b) => {
  b.onclick = async () => {
    ordemRanking = b.dataset.ordem;
    document.querySelectorAll('.ranking-opcoes .chip').forEach((x) => x.classList.toggle('ativa', x === b));
    desenharRanking(await pedirEstatisticas());
  };
});
// ----- Aba "Conta": trocar senha e sair -----
function carregarConta() {
  $('#conta-msg').textContent = '';
  $('#conta-msg').className = 'conta-msg';
  document.querySelectorAll('#dlg-perfil .conta-bloco').forEach((d) => (d.open = false));
  ['#ts-atual', '#ts-nova', '#ts-nova2'].forEach((id) => ($(id).value = ''));
  if (!socket) return;
  socket.emit('conta-dados', (d) => {
    if (!d) return;
    $('#conta-usuario').textContent = d.usuario;
    $('#conta-criada').textContent = new Date(d.criada).toLocaleDateString('pt-BR');
  });
}
function mensagemConta(texto, ok) {
  $('#conta-msg').textContent = texto;
  $('#conta-msg').className = 'conta-msg ' + (ok ? 'ok' : 'erro');
}
$('#bt-trocar-senha').onclick = () => {
  const atual = $('#ts-atual').value, nova = $('#ts-nova').value;
  if (!atual || !nova) return mensagemConta('Preencha a senha atual e a nova.');
  if (nova !== $('#ts-nova2').value) return mensagemConta('As duas senhas novas não estão iguais.');
  $('#bt-trocar-senha').disabled = true;
  socket.emit('trocar-senha', { atual, nova }, (r) => {
    $('#bt-trocar-senha').disabled = false;
    if (r && r.ok) {
      ['#ts-atual', '#ts-nova', '#ts-nova2'].forEach((id) => ($(id).value = ''));
      mensagemConta('Senha trocada! Os outros aparelhos vão precisar entrar de novo.', true);
    } else mensagemConta((r && r.erro) || 'Não deu certo.');
  });
};
$('#bt-sair-conta').onclick = async () => {
  if (!await perguntar({ titulo: 'Sair da sua conta?', texto: 'Para voltar, é só entrar com o seu usuário e a sua senha.', sim: 'Sair', perigo: true })) return;
  $('#dlg-perfil').close();
  sairDaConta(true);
};
// Enter dentro desses campos não fecha a janela: aperta o botão certo
document.querySelectorAll('#dlg-perfil .conta-bloco input').forEach((inp) => {
  inp.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    inp.closest('.conta-bloco').querySelector('button').click();
  });
});

function mostrarAba(nome) {
  document.querySelectorAll('#dlg-perfil .aba').forEach((a) => a.classList.toggle('ativa', a.dataset.aba === nome));
  document.querySelectorAll('#dlg-perfil .aba-conteudo').forEach((c) => (c.hidden = c.dataset.aba !== nome));
}
document.querySelectorAll('#dlg-perfil .aba').forEach((a) => (a.onclick = () => mostrarAba(a.dataset.aba)));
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
    canvas.width = canvas.height = 256;
    canvas.getContext('2d').drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 256, 256);
    socket.emit('avatar', canvas.toDataURL('image/jpeg', 0.88));
    aviso({ texto: 'Foto de perfil atualizada! Ela aparece no chat, na call e nos jogos.', icone: 'camera' });
  } catch (err) {
    aviso({ texto: 'Não consegui abrir essa imagem. Tente uma foto .jpg ou .png.', icone: 'triangle-alert' });
  }
};

// ---------- Cartão de uma pessoa (clique no nome ou na foto) ----------
let cartaoAbertoEm = 0;
async function abrirCartao(nome, ancora) {
  cartaoAbertoEm = Date.now();
  const c = $('#cartao-usuario');
  c.replaceChildren();
  const u = usuarios.find((x) => x.nome === nome);
  const topo = document.createElement('div');
  topo.className = 'cartao-u-topo';
  topo.append(elAvatar(nome, 80));
  const nomeEl = textoSpan(nome, 'titulo cartao-u-nome');
  nomeEl.style.color = cor(nome);
  const status = u ? (u.voz && info ? 'Em call: ' + (info.canaisVoz.find((x) => x.id === u.voz) || {}).nome : 'Online') : 'Offline';
  topo.append(nomeEl, textoSpan(status, 'sub'));
  c.append(topo);
  const est = document.createElement('div');
  est.className = 'cartao-u-estat';
  est.append(textoSpan('Carregando...', 'sub'));
  c.append(est);
  if (u && u.id !== eu && u.voz && u.voz === canalVoz && window.controleVolumeUsuario) c.append(controleVolumeUsuario(nome));
  else if (u && u.id !== eu && window.controleVolumeUsuario) c.append(textoSpan('Entre na mesma call que essa pessoa para mudar o volume dela.', 'sub dica-vol'));
  c.hidden = false;
  // posição perto do clique
  const r = ancora.getBoundingClientRect();
  const larg = 280;
  let x = r.right + 10;
  if (x + larg > innerWidth - 10) x = Math.max(10, r.left - larg - 10);
  c.style.left = x + 'px';
  c.style.top = Math.max(10, Math.min(innerHeight - 340, r.top - 20)) + 'px';
  const reg = registroDe(await pedirEstatisticas(), nome);
  est.replaceChildren();
  const linha = (ic, rot, val) => { const d = document.createElement('div'); d.append(icone(ic), textoSpan(rot), textoSpan(val, 'valor')); return d; };
  est.append(
    linha('headphones', 'Em call', formatarDuracao(reg && reg.call)),
    linha('gamepad-2', 'Jogando', formatarDuracao(reg && reg.jogando)),
    linha('trophy', 'Vitórias', String(reg ? somaVitorias(reg) : 0)),
  );
}

// ---------- Renomear canais ----------
async function renomearCanal(c) {
  const novo = await perguntar({ titulo: 'Mudar o nome', texto: `Novo nome para "${c.nome}":`, campo: c.nome, sim: 'Salvar' });
  if (novo && novo !== c.nome) socket.emit('renomear-canal', { id: c.id, nome: novo });
}
function botaoLapis(c) {
  const b = botaoIcone('pencil', '', 'lapis', 'Renomear');
  b.onclick = (e) => { e.stopPropagation(); renomearCanal(c); };
  return b;
}
$('#bt-renomear-chat').onclick = () => {
  const c = info && info.canaisTexto.find((x) => x.id === canalTexto);
  if (c) renomearCanal(c);
};

// ================= Configurações (sons e notificações) =================
const ligarCaixa = (id, chave, padraoLigado) => {
  const el = $(id);
  el.checked = padraoLigado ? guardar.get(chave) !== 'nao' : guardar.get(chave) === 'sim';
  el.onchange = () => guardar.set(chave, el.checked ? 'sim' : 'nao');
  return el;
};
ligarCaixa('#chk-sons', 'sons', true);
ligarCaixa('#chk-som-msg', 'som-msg', true);
const chkNotificar = ligarCaixa('#chk-notificar', 'notificar', false);
chkNotificar.addEventListener('change', async () => {
  if (!chkNotificar.checked || !('Notification' in window)) return;
  const p = await Notification.requestPermission();
  if (p !== 'granted') {
    chkNotificar.checked = false;
    guardar.set('notificar', 'nao');
    aviso({ texto: 'O navegador não deixou mostrar notificações.', icone: 'bell-off' });
  }
});
function ligarVolume(id, chave, padrao) {
  const el = $(id);
  el.value = guardar.get(chave) === null ? padrao : guardar.get(chave);
  el.oninput = () => {
    guardar.set(chave, el.value);
    Som.aplicarVolumes();
    if (chave === 'vol-trilha') { const g = $('#vol-trilha'); if (g) g.value = el.value; }
  };
}
ligarVolume('#vol-efeitos', 'vol-efeitos', 70);
ligarVolume('#vol-trilha-config', 'vol-trilha', 45);
$('#vol-efeitos').addEventListener('change', () => Som.tocar('pop'));

// ---------- Fundo com manchas ----------
(() => {
  if (document.documentElement.classList.contains('cel')) return; // no celular ele só gastaria bateria
  const fundo = $('#fundo');
  const cores = ['#ff6fae', '#f6c344', '#a6d14b', '#8c6cff', '#ff8a3d'];
  for (let i = 0; i < 9; i++) {
    const b = document.createElement('span');
    const tam = 140 + Math.random() * 260;
    b.style.width = b.style.height = tam + 'px';
    b.style.left = Math.random() * 100 + '%';
    b.style.top = Math.random() * 100 + '%';
    b.style.setProperty('--cor', cores[i % cores.length]);
    b.style.animationDuration = 18 + Math.random() * 20 + 's';
    b.style.animationDelay = -Math.random() * 20 + 's';
    fundo.append(b);
  }
})();

// Entra direto se este navegador já tem uma sessão guardada
// (espera todos os arquivos carregarem: voz, música e jogos se registram no conectar)
window.addEventListener('DOMContentLoaded', () => {
  const token = guardar.get(CHAVE_SESSAO);
  if (token) conectar(token);
  else modoLogin('entrar');
});
