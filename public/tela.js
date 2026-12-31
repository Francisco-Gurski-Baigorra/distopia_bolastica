'use strict';
// Qualidade da transmissão de tela.
//
// Nitidez:    textos, sites, planilhas. A tela vai sempre na resolução cheia. Se a internet ou o
//             computador apertar, quem cai é a quantidade de quadros, nunca a nitidez das letras.
// Fluidez:    jogos e vídeos. Mantém o movimento e usa a maior resolução que a internet aguenta.
// Automático: começa em nitidez e só passa para fluidez quando a tela parece jogo ou vídeo.
//
// Cada amigo recebe a sua própria cópia (conexão direta), então o ajuste é feito por conexão.

const MODOS_TELA = {
  auto: { nome: 'Automático', icone: 'wand-sparkles', dica: 'Escolhe sozinho: nitidez para textos e sites, fluidez para jogos e vídeos.' },
  nitidez: { nome: 'Nitidez', icone: 'eye', dica: 'Para textos, sites, planilhas e trabalhos. As letras ficam sempre legíveis.' },
  fluidez: { nome: 'Fluidez', icone: 'gamepad-2', dica: 'Para jogos e vídeos. O movimento fica mais liso.' },
};

const envioTela = {
  ativo: false,
  reels: false,           // Modo Reels: sempre fluidez
  escolha: 'auto',        // o que foi escolhido (auto, nitidez ou fluidez)
  modo: 'nitidez',        // o que está valendo agora (no automático, muda sozinho)
  codecJogo: 'video/H264', // formato mais leve para movimento (vira AV1 se a placa de vídeo fizer sozinha)
  ruins: new Map(),       // "modo formato" que falhou ou pesou demais -> até quando evitar
  tetoPc: Infinity,       // maior altura que o computador está aguentando em fluidez
  tetoAte: 0,             // quando tentar subir de novo
  tetoEspera: 45000,
  trocouEm: 0,
  vezesPesou: 0,
};

// ================= Preferências (valem para quando você transmite) =================
const modoExiste = (m) => typeof m === 'string' && Object.hasOwn(MODOS_TELA, m);
const escolhaTelaSalva = () => (modoExiste(guardar.get('modo-tela')) ? guardar.get('modo-tela') : 'auto');
function medidasTela() {
  const [h, q] = (guardar.get('qualidade-tela') || '1080-30').split('-').map(Number);
  return { altura: h || 1080, quadros: q || 30 };
}
// o que pedir ao navegador na hora de capturar a tela
function qualidadeTela() {
  const { altura, quadros } = medidasTela();
  return { height: { ideal: altura }, frameRate: { ideal: quadros, max: quadros } };
}

// AV1 feito pela placa de vídeo é o melhor dos dois mundos; sem isso, o H264 é o mais leve
(async () => {
  try {
    const r = await navigator.mediaCapabilities.encodingInfo({
      type: 'webrtc', video: { contentType: 'video/AV1', width: 1920, height: 1080, bitrate: 6e6, framerate: 60 },
    });
    if (r.supported && r.smooth && r.powerEfficient) envioTela.codecJogo = 'video/AV1';
  } catch { /* navegador sem essa consulta: fica no H264 */ }
})();

// ================= Começar e parar =================
// (espera um instante antes de enviar: se já for um jogo, começa direto em fluidez)
async function iniciarEnvioTela(reels) {
  const video = telaStream && telaStream.getVideoTracks()[0];
  if (!video) return;
  Object.assign(envioTela, {
    ativo: true, reels: !!reels, escolha: reels ? 'fluidez' : escolhaTelaSalva(),
    tetoPc: Infinity, tetoAte: 0, tetoEspera: 45000, trocouEm: performance.now(),
  });
  envioTela.ruins.clear();
  // Os formatos mais nítidos já pesaram neste computador esta semana: começa direto num leve e tenta de novo daqui a pouco
  envioTela.vezesPesou = 0;
  if (Date.now() - Number(guardar.get('tela-pesou') || 0) < 7 * 86400000) for (const f of FORMATOS_PESADOS) envioTela.ruins.set('nitidez ' + f, performance.now() + 15 * 60000);
  envioTela.modo = envioTela.escolha === 'fluidez' ? 'fluidez' : 'nitidez';
  marcarTipoTela(video);
  if (envioTela.escolha !== 'auto') return;
  ligarMedidor();
  if (await pareceJogo() && envioTela.ativo && envioTela.escolha === 'auto') await valerModoTela('fluidez');
}
function encerrarEnvioTela() {
  envioTela.ativo = false;
  desligarMedidor();
  for (const par of pares.values()) par.tela = null;
  fecharPainelQualidade();
}
// Avisa o navegador do que se trata: "text" protege as letras, "motion" protege o movimento
function marcarTipoTela(video) {
  try { video.contentHint = envioTela.modo === 'nitidez' ? 'text' : 'motion'; } catch { /* navegador antigo */ }
}

function escolherModoTela(escolha, quemPediu) {
  if (!modoExiste(escolha)) return;
  if (!quemPediu) guardar.set('modo-tela', escolha);
  if (!envioTela.ativo || envioTela.reels || envioTela.escolha === escolha) return;
  envioTela.escolha = escolha;
  if (quemPediu) aviso({ texto: `${quemPediu} mudou a qualidade da sua tela para ${MODOS_TELA[escolha].nome}.`, icone: MODOS_TELA[escolha].icone });
  if (escolha === 'auto') ligarMedidor();
  else { desligarMedidor(); valerModoTela(escolha); }
  avisarQuemAssiste();
}
async function valerModoTela(modo) {
  if (envioTela.modo === modo) return;
  envioTela.modo = modo;
  envioTela.trocouEm = performance.now();
  for (const par of pares.values()) if (par.tela) Object.assign(par.tela, { nivel: null, desde: performance.now(), bons: 0, fracos: 0, engasgos: 0, pesados: 0, parados: 0, trocando: 0, tentativas: 0 });
  avisarQuemAssiste();
  await trocarSemTravar(() => {
    const video = telaStream && telaStream.getVideoTracks()[0];
    if (video) marcarTipoTela(video);
  });
}
// Se o formato muda no meio de um quadro, o navegador trava até ele acabar, e a VOZ trava junto.
// Então: pausa a tela por um piscar, espera o quadro acabar, troca e continua.
async function trocarSemTravar(mudar) {
  await Promise.all([...pares.values()].filter((par) => par.tela).map(pausarEnvioTela));
  if (!envioTela.ativo) return;
  if (mudar) mudar();
  for (const par of pares.values()) aplicarEnvioTela(par); // aplicar também tira da pausa
}
function pausarEnvioTela(par) {
  const q = par.tela;
  q.pausadoEm = performance.now();
  q.fila = q.fila.then(async () => {
    const p = q.sender.getParameters();
    if (!p.encodings || !p.encodings[0]) return;
    p.encodings[0].active = false;
    await q.sender.setParameters(p);
    await new Promise((ok) => setTimeout(ok, Math.min(500, 100 + (q.msPorQuadro || 30) * 1.5)));
  }).catch(() => { /* sem pausa: troca direto */ });
  return q.fila;
}
// resolução ou quadros mudaram nas opções: vale na hora, sem parar a transmissão
async function aplicarCapturaTela() {
  const video = telaStream && telaStream.getVideoTracks()[0];
  if (!video) return;
  try { await video.applyConstraints(qualidadeTela()); } catch (e) { console.warn('Não deu para mudar a captura:', e.name); }
  for (const par of pares.values()) if (par.tela) { par.tela.nivel = null; par.tela.desde = performance.now(); aplicarEnvioTela(par); }
}

// ================= Formato do vídeo =================
// AV1 foi feito pensando também em telas: letra nítida gastando muito pouca internet.
const FORMATOS_PESADOS = ['video/AV1', 'video/VP9']; // quando é o processador que faz
function ordemFormatos() {
  const base = envioTela.modo === 'nitidez'
    ? ['video/AV1', 'video/VP9', 'video/VP8', 'video/H264']
    : [envioTela.codecJogo, 'video/H264', 'video/VP8', 'video/VP9', 'video/AV1'];
  const lista = [...new Set(base)];
  const bons = lista.filter((m) => !((envioTela.ruins.get(envioTela.modo + ' ' + m) || 0) > performance.now()));
  return [...bons, ...lista.filter((m) => !bons.includes(m))];
}
// (movimento no celular: H264, que qualquer aparelho abre com a placa de vídeo, sem esquentar)
function ordenarFormatos(codecs, par) {
  const ordem = ordemFormatos();
  if (envioTela.modo === 'fluidez' && noCelular(par)) { ordem.splice(ordem.indexOf('video/H264'), 1); ordem.unshift('video/H264'); }
  const lugar = (c) => { const i = ordem.indexOf(c.mimeType); return i < 0 ? 99 : i; };
  return codecs.map((c, i) => [c, i]).sort((a, b) => lugar(a[0]) - lugar(b[0]) || a[1] - b[1]).map(([c]) => c);
}

// ================= Ajuste de cada conexão =================
// Chamado assim que a tela entra numa conexão (antes de negociar com o amigo)
function prepararEnvioTela(par, sender) {
  par.tela = {
    par, sender, nivel: null, desde: performance.now(), antes: null, limite: null, subirDepois: 0,
    bons: 0, fracos: 0, engasgos: 0, pesados: 0, parados: 0, trocando: 0, tentativas: 0, fila: Promise.resolve(),
  };
  preferirFormato(par);
  aplicarEnvioTela(par);
  avisarQuemAssiste(par);
}
function preferirFormato(par) {
  const tr = par.pc.getTransceivers().find((t) => t.sender === par.tela.sender);
  if (!tr || !tr.setCodecPreferences) return;
  const caps = window.RTCRtpReceiver && RTCRtpReceiver.getCapabilities && RTCRtpReceiver.getCapabilities('video');
  if (!caps) return;
  try { tr.setCodecPreferences(ordenarFormatos(caps.codecs, par)); } catch (e) { console.warn('Formato do vídeo:', e.message); }
}

const proporcaoTela = () => {
  const s = telaStream && telaStream.getVideoTracks()[0] ? telaStream.getVideoTracks()[0].getSettings() : {};
  return s.width && s.height ? s.width / s.height : 16 / 9;
};
// Alturas possíveis em fluidez, da melhor para a pior
function niveisTela(q) {
  const cheia = (q.antes && q.antes.alturaFonte) || medidasTela().altura;
  return [cheia, ...[1440, 1080, 900, 720, 540, 480, 360].filter((h) => h < cheia * 0.93)];
}
// Abaixo de 540p já não dá para entender muita coisa. Então, com internet fraca, a partir do 480p
// a gente manda metade dos quadros: menos liso, mas dá para ver.
const quadrosDoNivel = (altura) => (altura < 540 ? 15 : medidasTela().quadros);
// Internet (kbps) que cada altura precisa para o movimento ficar bom
function precisaKbps(altura, formato) {
  const quadros = quadrosDoNivel(altura);
  const porPonto = { 'video/AV1': 0.036, 'video/VP9': 0.045 }[formato] || 0.06;
  const porSegundo = quadros > 30 ? 45 : quadros; // 60 quadros não gasta o dobro: um é quase igual ao outro
  return altura * altura * proporcaoTela() * porSegundo * porPonto / 1000;
}
// (quem está com o Distopia minimizado ou atrás de um jogo não conta: para ele nada é feito nem enviado)
const olhando = (p) => !!p.tela && p.vejo?.tela !== 0;
const quantosAssistem = () => Math.max(1, [...pares.values()].filter(olhando).length);
// Cada amigo assistindo é uma cópia a mais para o computador fazer. Com muita gente, 720p para não
// pesar no jogo de quem transmite (se a placa de vídeo faz o trabalho, não precisa).
function tetoTela(q) {
  const aguenta = (navigator.hardwareConcurrency || 4) >= 12 ? 3 : 2;
  if (noCelular(q.par)) return Math.min(envioTela.tetoPc, 720); // numa tela de celular, mais que isso nem aparece
  return Math.min(envioTela.tetoPc, q.placaDeVideo || quantosAssistem() <= aguenta ? Infinity : 720);
}
function nivelQueCabe(q, kbps) {
  const teto = tetoTela(q);
  const niveis = niveisTela(q).filter((h, i, l) => h <= teto || i === l.length - 1);
  return niveis.find((h) => precisaKbps(h, q.formato) <= kbps) || niveis[niveis.length - 1];
}

const degrauAcima = (q) => niveisTela(q).filter((h) => h > q.nivel && h <= tetoTela(q)).pop() || null;

function alvoDoEnvio(q) {
  const { quadros } = medidasTela();
  const cheia = niveisTela(q)[0];
  // cada amigo é um envio a mais na sua internet; pela ponte do servidor, vai mais leve para não atrasar a voz
  const tetoPorPessoa = q.par.pelaPonte ? 2500 : Math.max(2500, 24000 / quantosAssistem());
  if (envioTela.modo === 'nitidez') return { escala: 1, quadros, kbps: Math.min(tetoPorPessoa, cheia > 1080 ? 8000 : 5000) };
  if (!q.nivel) {
    // começa em 720p (ou perto disso) e sobe se a internet deixar. Se já sabemos que ela é fraca, começa menor
    const inicio = niveisTela(q).find((h) => h <= Math.min(800, tetoTela(q))) || cheia;
    q.nivel = q.cabe && q.medida ? Math.min(inicio, nivelQueCabe(q, q.cabe * 1.15)) : inicio;
  }
  // Gasta só o que esse tamanho precisa (ou o do degrau de cima, para saber se dá para subir) e deixa
  // uma folga para a voz: se a tela encher o caminho todo, a voz chega atrasada
  const acima = degrauAcima(q);
  const gasto = Math.max(precisaKbps(q.nivel, q.formato) * 1.5, acima ? precisaKbps(acima, q.formato) : 0);
  const folga = q.cabe && q.medida ? Math.max(300, q.cabe * 0.85) : Infinity;
  q.tetoKbps = Math.min(tetoPorPessoa, folga, gasto);
  return { escala: Math.max(1, cheia / q.nivel), quadros: quadrosDoNivel(q.nivel), kbps: q.tetoKbps };
}

// Os ajustes de uma conexão entram em fila: o navegador só aceita um por vez
function aplicarEnvioTela(par) {
  const q = par.tela;
  if (!q) return;
  q.fila = q.fila.then(async () => {
    if (par.tela !== q || !envioTela.ativo) return;
    const montar = (comFormato) => {
      const p = q.sender.getParameters();
      const e = p.encodings && p.encodings[0];
      if (!e) return null;
      const alvo = alvoDoEnvio(q);
      p.degradationPreference = 'maintain-resolution'; // quem decide a resolução somos nós
      e.maxBitrate = Math.round(alvo.kbps * 1000);
      e.maxFramerate = alvo.quadros;
      e.scaleResolutionDownBy = alvo.escala;
      e.priority = 'high'; // a tela tem preferência sobre a câmera
      e.active = par.vejo?.tela !== 0; // o celular do amigo está mostrando outra coisa: descansa
      const formato = comFormato && (p.codecs || []).length ? ordenarFormatos(p.codecs, par)[0] : null;
      if (formato) e.codec = formato; else delete e.codec;
      return p;
    };
    const p = montar(true);
    if (!p) return;
    try {
      await q.sender.setParameters(p);
    } catch {
      const semFormato = montar(false);
      if (semFormato) await q.sender.setParameters(semFormato);
    }
    q.pausadoEm = 0;
  }).catch((e) => console.warn('Ajuste da tela:', e.name, e.message));
}

// ================= Ronda: a cada 2 segundos confere como está cada envio =================
async function olharEnvioTela(par) {
  const q = par.tela;
  if (par.vejo?.tela === 0) { q.antes = null; q.parados = q.pesados = 0; return; }
  let st;
  try { st = await q.sender.getStats(); } catch { return; }
  if (par.tela !== q) return;
  let saida = null, fonte = null, par1 = null, transporte = null;
  st.forEach((r) => {
    if (r.type === 'outbound-rtp') saida = r;
    else if (r.type === 'media-source') fonte = r;
    else if (r.type === 'transport') transporte = r;
    else if (r.type === 'candidate-pair' && r.availableOutgoingBitrate) par1 = r;
  });
  if (!saida) return;
  if (transporte && transporte.selectedCandidatePairId) par1 = st.get(transporte.selectedCandidatePairId) || par1;
  const agora = {
    t: saida.timestamp, feitos: saida.framesEncoded || 0, tempo: saida.totalEncodeTime || 0, bytes: saida.bytesSent || 0,
    fonte: fonte && fonte.frames !== undefined ? fonte.frames : null,
    alturaFonte: fonte && fonte.height ? fonte.height : (q.antes && q.antes.alturaFonte) || 0,
  };
  const antes = q.antes;
  const mudouFonte = antes && antes.alturaFonte !== agora.alturaFonte;
  q.antes = agora;
  const formato = saida.codecId && st.get(saida.codecId) ? st.get(saida.codecId).mimeType : null;
  if (formato) q.formato = formato;
  if (q.pausadoEm && performance.now() - q.pausadoEm > 3000) aplicarEnvioTela(par); // nunca deixa a tela parada
  if (!antes || mudouFonte) { // primeira olhada, ou a janela transmitida mudou de tamanho
    if (q.nivel && !niveisTela(q).includes(q.nivel)) q.nivel = null;
    aplicarEnvioTela(par);
    return;
  }
  if (agora.t <= antes.t || agora.feitos < antes.feitos) return; // trocou de formato: a contagem recomeça

  const seg = (agora.t - antes.t) / 1000;
  const quadros = (agora.feitos - antes.feitos) / seg;
  const daFonte = agora.fonte !== null && antes.fonte !== null ? (agora.fonte - antes.fonte) / seg : (fonte && fonte.framesPerSecond) || 0;
  const ocupado = (agora.tempo - antes.tempo) / seg; // quanto do tempo o computador passou comprimindo
  const enviado = ((agora.bytes - antes.bytes) * 8) / 1000 / seg;
  const livre = par1 && par1.availableOutgoingBitrate ? par1.availableOutgoingBitrate / 1000 : null;
  const camera = camStream ? 400 : 0;
  const cabe = livre === null ? null : Math.max(100, (limiteLembrado(q, livre, enviado) - camera - 60) * 0.92);
  const idade = performance.now() - q.desde;
  const porque = saida.qualityLimitationReason || 'none';
  // A estimativa começa bem baixa e vai subindo. Só vale como medida depois de uns segundos
  // enviando de verdade (ou se já engasgou); antes disso ela seguraria a qualidade à toa.
  q.medida = !!q.teto || (idade > 8000 && enviado > 200) || (q.medida && enviado > 200);
  if (agora.feitos > antes.feitos) q.msPorQuadro = ((agora.tempo - antes.tempo) * 1000) / (agora.feitos - antes.feitos);
  Object.assign(q, { livre, cabe, placaDeVideo: !!saida.powerEfficientEncoder, larguraEnviada: saida.frameWidth, alturaEnviada: saida.frameHeight });

  // o formato que está saindo não é o que queremos (acabou de negociar, trocou de modo...)
  const quer = formatoDesejado(q);
  if (formato && quer && formato !== quer) trocarFormato(par);
  else q.trocando = q.tentativas = 0;

  // o formato não está funcionando: a tela mexe, a conexão está boa e nada é enviado
  const travado = par.pc.connectionState === 'connected' && daFonte >= 2 && agora.feitos === antes.feitos && (livre === null || livre > 250);
  q.parados = travado ? q.parados + 1 : 0;
  if (q.parados >= 3 && formato) { q.parados = 0; reprovarFormato(formato); return; }

  // o computador não está dando conta
  const pesado = porque === 'cpu' || ocupado > 0.88;
  q.pesados = pesado ? q.pesados + 1 : 0;
  if (q.pesados >= 3) {
    q.pesados = 0;
    const porSoftware = !q.placaDeVideo;
    if (envioTela.escolha === 'auto' && envioTela.modo === 'nitidez' && mexendo(5000) >= 0.6) return valerModoTela('fluidez'); // é jogo ou vídeo
    if (porSoftware && (formato === 'video/AV1' || formato === 'video/VP9')) return reprovarFormato(formato, true);
    if (envioTela.modo === 'fluidez') baixarTetoPc(q);
  }
  if (envioTela.tetoPc !== Infinity && !pesado && performance.now() > envioTela.tetoAte) {
    envioTela.tetoPc = Infinity; // passou um tempo: tenta de novo
    envioTela.tetoEspera = Math.min(envioTela.tetoEspera * 2, 300000);
  }

  if (envioTela.modo === 'fluidez') {
    ajustarNivel(par, { cabe, enviado, idade, quadros, daFonte, porque });
    const folga = q.medida ? cabe : 0;
    if (cabe !== null && Math.abs(folga - (q.folgaPara || 0)) > cabe * 0.1) { q.folgaPara = folga; aplicarEnvioTela(par); }
  }
  definirLimite(par, { porque, quadros, daFonte, pesado });
}

// O navegador vai chutando a internet para cima até engasgar, e cada engasgo atrasa a voz por uns
// segundos. Depois do primeiro, a gente lembra do limite por um tempo em vez de bater nele de novo.
function limiteLembrado(q, livre, enviado) {
  const agora = performance.now();
  if (q.livre && livre < q.livre * 0.8 && enviado > livre * 0.6) {
    q.teto = livre * 1.1;
    q.tetoEspera = Math.min((q.tetoEspera || 30000) * 2, 300000);
    q.tetoAte = agora + q.tetoEspera;
  }
  return agora < (q.tetoAte || 0) ? Math.min(livre, q.teto) : livre;
}

function formatoDesejado(q) {
  const p = q.sender.getParameters();
  return p.codecs && p.codecs.length ? ordenarFormatos(p.codecs, q.par)[0].mimeType : null;
}
function trocarFormato(par) {
  const q = par.tela;
  const agora = performance.now();
  if (!q.trocando) { q.trocando = agora; pausarEnvioTela(par); aplicarEnvioTela(par); return; } // primeiro tenta trocar ao vivo
  if (agora - q.trocando < 4500 || q.tentativas >= 2) return;
  q.trocando = agora; // o navegador não sabe trocar ao vivo: combina de novo com o amigo
  q.tentativas++;
  preferirFormato(par);
  negociar(par);
}
function reprovarFormato(formato, pesou) {
  console.warn(`Tela: ${formato} ${pesou ? 'pesou demais' : 'não funcionou'} (${envioTela.modo}), trocando.`);
  // cada vez que pesa, espera o dobro para tentar de novo (senão a tela engasgaria de 3 em 3 minutos)
  const ate = pesou ? performance.now() + Math.min(180000 * 2 ** envioTela.vezesPesou++, 3600000) : Infinity;
  if (pesou) guardar.set('tela-pesou', String(Date.now()));
  // se o AV1 pesou, o VP9 também pesaria: vai direto para um mais leve
  for (const f of pesou ? FORMATOS_PESADOS : [formato]) envioTela.ruins.set(envioTela.modo + ' ' + f, ate);
  for (const par of pares.values()) if (par.tela) Object.assign(par.tela, { trocando: 0, tentativas: 0, pesados: 0, parados: 0 });
  trocarSemTravar();
}
function baixarTetoPc(q) {
  const abaixo = niveisTela(q).find((h) => h < (q.nivel || 720) && h >= 540);
  envioTela.tetoAte = performance.now() + envioTela.tetoEspera;
  if (!abaixo) return;
  envioTela.tetoPc = abaixo;
  for (const par of pares.values()) {
    if (!par.tela) continue;
    par.tela.pesados = 0; // um degrau por vez, mesmo com vários amigos assistindo
    if ((par.tela.nivel || 0) > abaixo) { par.tela.nivel = abaixo; aplicarEnvioTela(par); }
  }
}

// Fluidez: sobe e desce a resolução com calma, conforme a internet
function ajustarNivel(par, { cabe, enviado, idade, quadros, daFonte, porque }) {
  const q = par.tela;
  if (!q.nivel) return;
  if (q.nivel > tetoTela(q)) { // entrou mais gente para assistir
    q.nivel = nivelQueCabe(q, cabe === null ? Infinity : cabe);
    aplicarEnvioTela(par);
    return;
  }
  if (cabe === null) return;
  const precisa = precisaKbps(q.nivel, q.formato);
  const urgente = idade > 2500 && cabe < precisa * 0.5; // muito abaixo: não fica insistindo travado
  if (idade < 4000 && !urgente) return; // o navegador ainda está medindo a internet
  q.fracos = urgente ? 2 : cabe < precisa * 0.75 ? q.fracos + 1 : 0;
  // a internet até cabe, mas a imagem é difícil demais e os quadros estão caindo
  q.engasgos = porque === 'bandwidth' && daFonte > 10 && quadros < Math.min(daFonte, quadrosDoNivel(q.nivel)) * 0.55 ? q.engasgos + 1 : 0;
  const niveis = niveisTela(q);
  if (q.fracos >= 2 || q.engasgos >= 2) {
    const abaixo = niveis.find((h) => h < q.nivel) || q.nivel;
    const novo = q.fracos >= 2 ? Math.min(abaixo, nivelQueCabe(q, cabe)) : abaixo;
    // se caiu logo depois de subir, foi cedo demais: espera mais para tentar de novo
    const cedo = q.subiuEm && performance.now() - q.subiuEm < 20000;
    q.castigo = cedo ? Math.min((q.castigo || 12000) * 2, 120000) : 6000;
    q.subirDepois = performance.now() + q.castigo;
    q.fracos = q.engasgos = q.bons = 0;
    if (novo !== q.nivel) { q.nivel = novo; aplicarEnvioTela(par); }
    return;
  }
  // um degrau por vez
  const acima = degrauAcima(q);
  q.bons = acima && daParaSubir(q, acima, { cabe, enviado, porque }) ? q.bons + 1 : 0;
  if (q.bons >= 2 && performance.now() > q.subirDepois) {
    q.bons = 0;
    q.nivel = acima;
    q.subiuEm = performance.now();
    aplicarEnvioTela(par);
  }
}
function daParaSubir(q, acima, { cabe, enviado, porque }) {
  let precisa = precisaKbps(acima, q.formato);
  // imagem fácil (gasta menos do que o permitido, com qualidade): o tamanho maior também vai gastar menos
  const pontos = (h) => h * h * quadrosDoNivel(h);
  if (porque !== 'bandwidth' && enviado < q.tetoKbps * 0.8) precisa = Math.min(precisa, enviado * pontos(acima) / pontos(q.nivel));
  // o navegador às vezes acha que a internet é melhor do que é: se ainda não passou perto disso, pede mais certeza
  const jaPassou = precisa <= enviado * 1.2;
  return precisa * (jaPassou ? 1.2 : 1.6) <= cabe;
}

// O que está segurando a qualidade (para mostrar para quem assiste e para quem transmite)
function definirLimite(par, { porque, quadros, daFonte, pesado }) {
  const q = par.tela;
  let limite = null;
  if (envioTela.modo === 'fluidez') {
    const cheia = niveisTela(q)[0];
    if (q.nivel && q.nivel <= 540 && q.nivel < cheia * 0.7) limite = envioTela.tetoPc <= q.nivel ? 'pc' : 'internet';
  } else if (daFonte > 8 && quadros < Math.min(daFonte, 30) * 0.3) {
    limite = pesado || porque === 'cpu' ? 'pc' : 'internet';
  }
  // só avisa se durar uns segundos, para não piscar à toa
  q.vendo = limite === q.vendoQual ? (q.vendo || 0) + 1 : 0;
  q.vendoQual = limite;
  if (q.vendo >= 2 && q.limite !== limite) { q.limite = limite; avisarQuemAssiste(par); }
}

// ================= Conversa com quem assiste =================
// Vai pelo mesmo caminho das mensagens de conexão: só chega em quem está na mesma sala.
const recadosTela = new Map(); // id de quem transmite -> { escolha, modo, limite, reels }
function avisarQuemAssiste(so) {
  if (!envioTela.ativo || !socket) return;
  for (const par of so ? [so] : pares.values()) {
    if (!par.tela) continue;
    socket.emit('sinal', { para: par.id, dados: { tela: { escolha: envioTela.escolha, modo: envioTela.modo, reels: envioTela.reels, limite: par.tela.limite || null } } });
  }
  desenharPainelQualidade();
}
function receberRecadoTela(de, r) {
  if (!r || typeof r !== 'object') return;
  const quem = usuarios.find((u) => u.id === de);
  if (r.pedido) { // quem assiste pediu outro modo
    if (envioTela.ativo && quem) escolherModoTela(r.pedido, quem.nome);
    return;
  }
  if (r.naoAbre) { // o navegador do amigo não conseguiu abrir este formato
    const par = pares.get(de);
    if (par && par.tela && typeof r.naoAbre === 'string') reprovarFormato(r.naoAbre);
    return;
  }
  if (!modoExiste(r.escolha) || !modoExiste(r.modo)) return;
  recadosTela.set(de, { escolha: r.escolha, modo: r.modo, reels: !!r.reels, limite: ['internet', 'pc'].includes(r.limite) ? r.limite : null, em: performance.now() });
  atualizarInfoTela(de);
  desenharPainelQualidade();
}

// ================= Automático: a tela parece jogo ou vídeo? =================
const medidor = { timer: null, video: null, pequeno: null, recortes: null, ultimo: null, amostras: [] };
function ligarMedidor() {
  desligarMedidor();
  if (!telaStream) return;
  medidor.video = document.createElement('video');
  medidor.video.muted = true;
  medidor.video.playsInline = true;
  medidor.video.srcObject = new MediaStream(telaStream.getVideoTracks());
  medidor.video.play().catch(() => {});
  const tela = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };
  medidor.pequeno = medidor.pequeno || tela(64, 36);
  medidor.recortes = medidor.recortes || tela(320, 40);
  medidor.timer = setInterval(medirMovimento, 500);
}
function desligarMedidor() {
  clearInterval(medidor.timer);
  medidor.timer = null;
  if (medidor.video) { medidor.video.srcObject = null; medidor.video = null; }
  medidor.ultimo = null;
  medidor.amostras = [];
}
function medirMovimento() {
  const v = medidor.video;
  if (!v || v.readyState < 2 || !v.videoWidth || !envioTela.ativo) return;
  // quanto da tela mudou desde a última olhada
  const g = medidor.pequeno;
  g.drawImage(v, 0, 0, 64, 36);
  const d = g.getImageData(0, 0, 64, 36).data;
  const luz = new Uint8Array(64 * 36);
  for (let i = 0; i < luz.length; i++) luz[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10;
  let mudou = 0;
  if (medidor.ultimo) for (let i = 0; i < luz.length; i++) if (Math.abs(luz[i] - medidor.ultimo[i]) > 14) mudou++;
  const primeira = !medidor.ultimo;
  medidor.ultimo = luz;
  if (primeira) return;
  // áreas de cor lisa: sites e programas têm muitas; jogos 3D e vídeos quase não têm
  const r = medidor.recortes;
  for (let i = 0; i < 8; i++) {
    const x = Math.round((v.videoWidth - 40) * ((i % 4) + 0.5) / 4);
    const y = Math.round((v.videoHeight - 40) * (i < 4 ? 0.33 : 0.67));
    r.drawImage(v, x, y, 40, 40, i * 40, 0, 40, 40);
  }
  const e = r.getImageData(0, 0, 320, 40).data;
  let iguais = 0, total = 0;
  for (let i = 0; i < e.length - 4; i += 4) {
    if ((i / 4) % 40 === 39) continue; // borda entre recortes
    total++;
    if (e[i] === e[i + 4] && e[i + 1] === e[i + 5] && e[i + 2] === e[i + 6]) iguais++;
  }
  const agora = performance.now();
  medidor.amostras.push({ t: agora, mudou: mudou / luz.length, liso: iguais / total });
  medidor.amostras = medidor.amostras.filter((a) => agora - a.t < 11000);
  decidirModoTela(agora);
}
const lisura = (l) => l.reduce((s, a) => s + a.liso, 0) / (l.length || 1);
// Olhadinha antes de começar a enviar: meio segundo se a tela está parada, 1 segundo se está mexendo
async function pareceJogo() {
  const fim = performance.now() + 1200;
  while (performance.now() < fim && envioTela.ativo) {
    await new Promise((ok) => setTimeout(ok, 200));
    medirMovimento();
    const l = medidor.amostras;
    if (l.length >= 2 && l.every((a) => a.mudou < 0.05)) return false;
  }
  const l = medidor.amostras;
  return l.length >= 3 && lisura(l) < 0.5 && l.every((a) => a.mudou > 0.12);
}
// fração das últimas olhadas em que a tela estava se mexendo bastante
function mexendo(ms) {
  const agora = performance.now();
  const l = medidor.amostras.filter((a) => agora - a.t < ms);
  return l.length >= 3 ? l.filter((a) => a.mudou > 0.2).length / l.length : 0;
}
function decidirModoTela(agora) {
  const desde = agora - envioTela.trocouEm;
  if (envioTela.escolha !== 'auto' || desde < 2500) return;
  const ultimas = (ms) => medidor.amostras.filter((a) => agora - a.t < ms);
  const parte = (l, f) => (l.length ? l.filter(f).length / l.length : 0);
  if (envioTela.modo === 'nitidez') {
    const longo = ultimas(10500);
    const semParar = (ms, liso) => { const l = ultimas(ms); return l.length >= 2 && agora - l[0].t > ms - 1100 && lisura(l) < liso && l.every((a) => a.mudou > 0.2); };
    // Jogo 3D ou vídeo: 2 segundos de movimento bastam. Cores mais chapadas (Minecraft, ou alguém
    // rolando uma página de fotos): 4 segundos. Muita cor lisa (alguém rolando um texto): 10 segundos.
    const jogo = semParar(2100, 0.5) || semParar(4300, 0.72);
    const movimentoSemParar = longo.length >= 9 && longo[0].t < agora - 9000 && parte(longo, (a) => a.mudou > 0.2) >= 0.85;
    if (jogo || movimentoSemParar) valerModoTela('fluidez');
  } else {
    const l = ultimas(5000);
    if (desde > 5000 && l.length >= 4 && parte(l, (a) => a.mudou > 0.08) <= 0.2) valerModoTela('nitidez');
  }
}

// ================= Câmera mais leve enquanto você transmite a tela =================
// A câmera aparece pequena quando tem tela: vai em 360p e sobra internet para a tela.
// (também vai leve quando a conexão passa pela ponte do servidor)
// Cada amigo recebe na medida do quadro que está vendo, e nada quando a call não está na frente dele (ver oQueVejo, em celular.js).
const noCelular = (par) => !!usuarios.find((u) => u.id === par?.id)?.celular;
const KBPS_CAMERA = { 720: 2500, 540: 1100, 360: 450, 180: 170 };
function ajustarCamera(par) {
  const track = camStream && camStream.getVideoTracks()[0];
  const sender = track && par.envios.get(track);
  if (par.camSender !== sender) {
    par.camSender = sender; par.camAjuste = '720|2500|1'; par.camTeto = 540; par.camPulo = 0; par.camEspera = 2000; // ligou a câmera agora
    if (sender) for (const ms of [600, 1000, 1500]) setTimeout(medirCamera, ms, par);
  }
  if (!sender) return;
  const pequena = envioTela.ativo || par.pelaPonte || (soDedo && pares.size > 2) || par.vejo?.cam === 1;
  const altura = par.vejo?.mini ? 180 : Math.min(par.camTeto, pequena ? 360 : soDedo || noCelular(par) ? 540 : 720);
  const ativa = par.vejo?.cam !== 0;
  // quadro pequeno no computador de um amigo: menos pontos, mas com capricho (se a sua internet está livre)
  const kbps = altura === 360 && !envioTela.ativo && !par.pelaPonte && !soDedo && !noCelular(par) ? 750 : KBPS_CAMERA[altura];
  const ajuste = [altura, kbps, ativa ? 1 : 0].join('|');
  if (par.camAjuste === ajuste) return;
  const p = sender.getParameters();
  const e = p.encodings && p.encodings[0];
  if (!e) return;
  const { width: w = 1280, height: h = 720 } = track.getSettings();
  e.scaleResolutionDownBy = Math.max(1, Math.min(w, h) / altura);
  e.maxBitrate = kbps * 1000;
  if (altura === 180) e.maxFramerate = 20; else delete e.maxFramerate; // nas fotinhas dos jogos ela é copiada 20 vezes por segundo
  e.active = ativa;
  par.camAjuste = ajuste;
  par.camDesde = performance.now();
  sender.setParameters(p).catch(() => { par.camAjuste = null; });
}
// Internet fraca até este amigo: a imagem diminui em vez de encher de quadradinhos, e sobra espaço para a voz.
// Começa em 540 e sobe para 720 assim que o navegador mede que cabe.
async function medirCamera(par) {
  if (!camStream || !par.camSender || par.vejo?.cam === 0 || par.pc.connectionState !== 'connected') return;
  let st;
  try { st = await par.camSender.getStats(); } catch { return; }
  if (!par.camSender || !par.camAjuste) return;
  let livre = 0, saida = null;
  st.forEach((r) => {
    if (r.type === 'candidate-pair' && r.availableOutgoingBitrate) livre = Math.max(livre, r.availableOutgoingBitrate / 1000);
    if (r.type === 'outbound-rtp') saida = r;
  });
  const era = par.camTeto, quer = parseInt(par.camAjuste, 10), agora = performance.now();
  const inteira = !!saida && Math.min(saida.frameWidth || 0, saida.frameHeight || 0) > quer * 0.9;
  if (!livre) par.camTeto = 720; // Firefox: não conta quanto cabe, ele mesmo ajusta
  else if (livre < 450) par.camTeto = 360;
  else if (livre > 1400 && inteira && agora - par.camDesde > 3500) par.camTeto = 720; // já aguentou uns segundos sem engasgar
  else if (era === 360) par.camTeto = livre > 650 ? 540 : 360;
  else if (livre < 900) par.camTeto = 540;
  if (par.camTeto !== era) return ajustarCamera(par);
  // O navegador começa mandando uma imagem minúscula e leva uns 15 segundos para aumentar. Quando a medida mostra que a
  // imagem inteira cabe com folga, mudar a preferência faz ele esquecer esse limite e ir direto para o tamanho certo.
  if (!saida || inteira || saida.qualityLimitationReason !== 'bandwidth' || agora < par.camPulo) return;
  if (livre < KBPS_CAMERA[quer] * 1.3 || (saida.targetBitrate || 0) < KBPS_CAMERA[quer] * 600) return;
  par.camEspera = Math.min(120000, par.camEspera * 2);
  par.camPulo = agora + par.camEspera; // se diminuiu de novo, a imagem é que é difícil: não fica insistindo
  par.camDesde = agora;
  const p = par.camSender.getParameters();
  p.degradationPreference = p.degradationPreference === 'balanced' ? 'maintain-framerate' : 'balanced';
  par.camSender.setParameters(p).catch(() => {});
}
// Um amigo avisou o que está na tela dele: { cam: 0 nada, 1 pequena, 2 grande; mini: do tamanho de uma foto; tela: 0 ou 1 }
function receberVejo(de, v) {
  const par = pares.get(de);
  if (!par || !v || typeof v !== 'object') return;
  const antes = par.vejo;
  par.vejo = { cam: [0, 1].includes(v.cam) ? v.cam : 2, mini: v.cam === 1 && !!v.mini, tela: v.tela === 0 ? 0 : 1 };
  ajustarCamera(par);
  // mudou quantos estão olhando: a internet que sobrou (ou faltou) é dividida de novo entre eles
  if (par.tela && (antes?.tela ?? 1) !== par.vejo.tela) { for (const p of pares.values()) aplicarEnvioTela(p); desenharPainelQualidade(); }
}

// ================= O que está chegando (para quem assiste) =================
const chegando = new Map(); // id de quem transmite -> números da última olhada
async function olharChegada(id) {
  const par = pares.get(id);
  const u = usuarios.find((x) => x.id === id);
  const stream = par && u && par.streams.get(u.telaId);
  const track = stream && stream.getVideoTracks()[0];
  const receptor = track && par.pc.getReceivers().find((r) => r.track === track);
  if (!receptor) return;
  let st;
  try { st = await receptor.getStats(); } catch { return; }
  let r = null;
  st.forEach((x) => { if (x.type === 'inbound-rtp') r = x; });
  if (!r) return;
  const antes = chegando.get(id);
  const agora = { t: r.timestamp, bytes: r.bytesReceived || 0, vistos: r.framesDecoded || 0, pacotes: r.packetsReceived || 0, formato: r.codecId && st.get(r.codecId) ? st.get(r.codecId).mimeType : '', semAbrir: 0 };
  if (antes && antes.t < agora.t && antes.track === track.id) {
    const seg = (agora.t - antes.t) / 1000;
    agora.kbps = ((agora.bytes - antes.bytes) * 8) / 1000 / seg;
    agora.quadros = (agora.vistos - antes.vistos) / seg;
    // chega vídeo mas nada aparece: pede para quem transmite usar outro formato
    if (agora.pacotes - antes.pacotes > 15 && agora.vistos === antes.vistos) agora.semAbrir = antes.semAbrir + 1;
    if (agora.semAbrir >= 4 && agora.formato) {
      agora.semAbrir = 0;
      socket.emit('sinal', { para: id, dados: { tela: { naoAbre: agora.formato } } });
    }
  }
  agora.track = track.id;
  chegando.set(id, agora);
}

let rondaOcupada = false;
async function rondaTela() {
  if (!canalVoz || rondaOcupada) return;
  rondaOcupada = true;
  try {
    for (const par of [...pares.values()]) {
      cobrarResposta(par);
      if (performance.now() - (par.viuCaminhoEm || 0) > 8000) await verCaminho(par);
      ajustarCamera(par);
      await medirCamera(par);
      if (par.tela && envioTela.ativo) await olharEnvioTela(par);
    }
    for (const [chave, t] of tiles) {
      if (!chave.startsWith('s:')) continue;
      const id = chave.slice(2);
      if (id !== eu) await olharChegada(id);
      atualizarInfoTela(id);
    }
    for (const [id, r] of recadosTela) if (!tiles.has('s:' + id) && performance.now() - r.em > 10000) { recadosTela.delete(id); chegando.delete(id); }
    if (!$('#painel-qualidade').hidden) desenharPainelQualidade();
  } finally {
    rondaOcupada = false;
  }
}
setInterval(rondaTela, 2000);

// ================= Botões em cima da tela =================
// (a medida é do caminho inteiro: não dá para saber de qual lado está a lentidão)
const textoLimite = (limite, nome) => (limite === 'internet'
  ? `Internet lenta entre você e ${nome}`
  : `O computador de ${nome} está no limite`);
const meuLimite = (limite) => (limite === 'internet' ? 'Internet lenta para enviar a sua tela' : 'Seu computador está no limite');

function montarControlesTela(t) {
  const caixa = document.createElement('div');
  caixa.className = 'acoes-tela';
  const info = document.createElement('span');
  info.className = 'info-tela';
  info.hidden = true;
  const qualidade = botaoIcone('gauge', 'Qualidade', 'bt-qualidade-tela', 'Qualidade desta transmissão');
  const cheia = botaoIcone('maximize-2', '', 'bt-cheia-tela', 'Tela cheia');
  qualidade.onclick = () => abrirPainelQualidade(t.dataset.id, qualidade);
  cheia.onclick = () => { if (window.Cel?.ativo) Cel.telaCheia(t); else if (document.fullscreenElement) document.exitFullscreen(); else t.requestFullscreen?.(); };
  caixa.append(info, qualidade, cheia);
  for (const ev of ['click', 'dblclick']) caixa.addEventListener(ev, (e) => e.stopPropagation());
  t.append(caixa);
}
function atualizarInfoTela(id) {
  const t = tiles.get('s:' + id);
  const info = t && t.querySelector('.info-tela');
  if (!info) return;
  const v = t.querySelector('video');
  const minha = id === eu;
  const nome = t.dataset.nome || 'quem transmite';
  const recado = recadosTela.get(id);
  const limite = minha ? limiteDoEnvio() : recado && recado.limite;
  info.hidden = !v.videoHeight || (minha && !limite);
  info.classList.toggle('fraca', !!limite);
  info.replaceChildren();
  if (limite) info.append(icone('triangle-alert'), textoSpan(minha ? meuLimite(limite) : textoLimite(limite, nome)));
  else info.append(textoSpan(v.videoHeight + 'p'));
}
// o pior caso entre as pessoas que estão assistindo
function limiteDoEnvio() {
  const l = [...pares.values()].map((p) => olhando(p) && p.tela.limite).filter(Boolean);
  return l.includes('internet') ? 'internet' : l[0] || null;
}

// ================= Painel "Qualidade" =================
let painelDe = null; // id de quem transmite
let desenhoPainel = '';
function abrirPainelQualidade(id, botao) {
  const p = $('#painel-qualidade');
  if (!p.hidden && painelDe === id) return fecharPainelQualidade();
  painelDe = id;
  // em tela cheia, só aparece o que está dentro do vídeo
  (document.fullscreenElement || document.body).append(p);
  p.hidden = false;
  desenharPainelQualidade();
  const r = botao.getBoundingClientRect();
  p.style.top = Math.min(r.bottom + 8, Math.max(8, innerHeight - p.offsetHeight - 8)) + 'px';
  p.style.left = Math.max(8, Math.min(r.right - p.offsetWidth, innerWidth - p.offsetWidth - 8)) + 'px';
}
function fecharPainelQualidade() {
  const p = $('#painel-qualidade');
  painelDe = null;
  desenhoPainel = '';
  p.hidden = true;
  if (p.parentElement !== document.body) document.body.append(p); // estava dentro da tela cheia
}
function desenharPainelQualidade() {
  const p = $('#painel-qualidade');
  if (p.hidden || !painelDe) return;
  const t = tiles.get('s:' + painelDe);
  if (!t) return fecharPainelQualidade();
  const minha = painelDe === eu;
  const recado = recadosTela.get(painelDe);
  const estado = minha ? envioTela : recado || { escolha: 'auto', modo: 'nitidez' };
  const nome = t.dataset.nome || '';
  $('#painel-qualidade-numeros').textContent = minha ? resumoDoEnvio() : resumoDaChegada(painelDe, t, recado);
  const desenho = [painelDe, estado.escolha, estado.modo, estado.reels].join('|');
  if (desenho === desenhoPainel) return;
  desenhoPainel = desenho;
  const lista = $('#lista-modos-tela');
  lista.replaceChildren();
  $('#painel-qualidade-sub').textContent = estado.reels
    ? 'No Modo Reels a transmissão fica sempre em Fluidez.'
    : minha ? 'Vale na hora, para todo mundo que está vendo a sua tela.' : `Muda a tela que ${nome} está transmitindo, para todo mundo.`;
  for (const [id, m] of Object.entries(estado.reels ? {} : MODOS_TELA)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'modo-tela' + (estado.escolha === id ? ' ativo' : '');
    b.setAttribute('aria-pressed', estado.escolha === id);
    const textos = document.createElement('span');
    const titulo = document.createElement('b');
    titulo.textContent = m.nome + (id === 'auto' && estado.escolha === 'auto' ? ` (agora: ${MODOS_TELA[estado.modo].nome})` : '');
    const dica = document.createElement('small');
    dica.textContent = m.dica;
    textos.append(titulo, dica);
    b.append(icone(m.icone), textos);
    b.onclick = () => {
      if (minha) escolherModoTela(id);
      else {
        socket.emit('sinal', { para: painelDe, dados: { tela: { pedido: id } } });
        recadosTela.set(painelDe, { ...estado, escolha: id, em: performance.now() });
      }
      desenharPainelQualidade();
    };
    lista.append(b);
  }
  const medidas = $('#rotulo-medidas-tela');
  medidas.hidden = !minha;
  if (minha) $('#sel-qualidade-ao-vivo').value = medidasSalvas();
}
const nomeFormato = (m) => (m || '').replace('video/', '');
const emMega = (kbps) => (kbps < 100 ? 'menos de 0,1 Mbps' : emMegaExato(kbps));
const emMegaExato = (kbps) => (kbps / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' Mbps';
function resumoDoEnvio() {
  const l = [...pares.values()].filter((p) => olhando(p) && p.tela.alturaEnviada);
  if (pares.size && ![...pares.values()].some(olhando)) return 'Ninguém está com a sua tela na frente agora, então ela está descansando. Volta sozinha quando alguém olhar.';
  if (!l.length) return pares.size ? 'Começando a enviar...' : 'Ninguém está assistindo ainda.';
  const q = l.reduce((a, b) => (b.tela.alturaEnviada < a.tela.alturaEnviada ? b : a)).tela;
  const partes = [`Enviando em ${q.larguraEnviada}x${q.alturaEnviada} (${nomeFormato(q.formato)}) para ${l.length} ${l.length === 1 ? 'pessoa' : 'pessoas'}.`];
  if (q.livre) partes.push(`Internet para enviar: ${emMega(q.livre)}.`);
  const limite = limiteDoEnvio();
  if (limite) partes.push(meuLimite(limite) + '.');
  return partes.join(' ');
}
function resumoDaChegada(id, t, recado) {
  const v = t.querySelector('video');
  const c = chegando.get(id);
  if (!v.videoHeight) return 'Esperando a imagem chegar...';
  const partes = [`Chegando em ${v.videoWidth}x${v.videoHeight}${c && c.formato ? ` (${nomeFormato(c.formato)})` : ''}`];
  if (c && c.kbps !== undefined) partes.push(`${Math.round(c.quadros)} quadros por segundo, ${emMega(c.kbps)}`);
  return partes.join(', ') + '.' + (recado && recado.limite ? ` ${textoLimite(recado.limite, t.dataset.nome)}.` : '');
}
const medidasSalvas = () => {
  const v = guardar.get('qualidade-tela') || '1080-30';
  return [...$('#sel-qualidade').options].some((o) => o.value === v) ? v : '1080-30';
};
function escolherMedidas(valor) {
  guardar.set('qualidade-tela', valor);
  aplicarCapturaTela();
}

document.addEventListener('pointerdown', (e) => {
  if (!$('#painel-qualidade').hidden && !e.target.closest('#painel-qualidade, .bt-qualidade-tela')) fecharPainelQualidade();
});
document.addEventListener('fullscreenchange', fecharPainelQualidade);

// as mesmas opções também ficam nas Configurações
$('#sel-qualidade-ao-vivo').append(...[...$('#sel-qualidade').options].map((o) => o.cloneNode(true)));
$('#sel-qualidade-ao-vivo').onchange = (e) => escolherMedidas(e.target.value);
$('#sel-qualidade').onchange = (e) => escolherMedidas(e.target.value);
$('#sel-modo-tela').onchange = (e) => escolherModoTela(e.target.value);
function preencherConfigTela() {
  $('#sel-qualidade').value = medidasSalvas();
  $('#sel-modo-tela').value = escolhaTelaSalva();
}
