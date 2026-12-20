'use strict';
// TRUCO GAÚCHO — baralho espanhol de 40 cartas (sem 8, 9 e coringas).
// 1x1, 2x2 ou 3x3 (decidido pelo número de pessoas nos times).
// Ordem das cartas (da mais forte para a mais fraca):
//   Ás de espada (Espadão), Ás de basto (Bastião), 7 de espada, 7 de ouro, 3, 2,
//   Ás de copa e de ouro, 12 (rei), 11 (cavalo), 10 (sota), 7 de copa e de basto, 6, 5, 4.
// Truco (2) -> Retruco (3) -> Vale quatro (4). Envido (2), Real envido (3), Falta envido.
// Em dupla e trio, quem pede e responde o envido é o PÉ de cada time (o último do time a jogar).
// Flor (3 cartas do mesmo naipe) vale 3 e anula o envido; flor contra flor vale 6. Partida de 24 (ou 12) pontos.

const NAIPES = ['espadas', 'bastos', 'ouros', 'copas'];
const NUMEROS = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];
const NOME_TIME = { laranja: 'Brasa', azul: 'Geada' };
const VALOR_TRUCO = [1, 2, 3, 4];
const NOME_TRUCO = ['', 'Truco', 'Retruco', 'Vale quatro'];
const NOME_ENVIDO = { envido: 'Envido', real: 'Real envido', falta: 'Falta envido' };
const TEMPOS = [20, 30, 45];
const PONTOS = [12, 24];
const SINAIS = {
  espadao: 'Tenho o Espadão', bastiao: 'Tenho o Bastião', 'sete-espada': 'Tenho o 7 de espada', 'sete-ouro': 'Tenho o 7 de ouro',
  tres: 'Tenho 3', dois: 'Tenho 2', 'envido-bom': 'Tenho envido bom', 'envido-fraco': 'Meu envido é fraco', nada: 'Não tenho nada', truca: 'Pode trucar', corre: 'Melhor correr',
};
const FALAS = {
  truco: ['TRUCO!', 'TRUCO, TCHÊ!', 'TRUUUCO!'],
  retruco: ['RETRUCO!', 'QUERO RETRUCO!'],
  vale4: ['VALE QUATRO!', 'VALE QUATRO, BAGUAL!'],
  quero: ['QUERO!', 'QUERO, BAH!', 'É CLARO QUE QUERO!'],
  naoquero: ['NÃO QUERO!', 'NÃO QUERO, TCHÊ.', 'DESSA EU CORRO!'],
  envido: ['ENVIDO!'],
  real: ['REAL ENVIDO!'],
  falta: ['FALTA ENVIDO!'],
  flor: ['FLOR!', 'FLOR, BARBARIDADE!'],
  contraflor: ['CONTRAFLOR!'],
  mazo: ['ME VOU AO MAZO!', 'VOU PRO MAZO.'],
};
const sortear = (l) => l[Math.floor(Math.random() * l.length)];
const outro = (t) => (t === 'laranja' ? 'azul' : 'laranja');

// ---------- Cartas ----------
function forca(c) {
  if (c.n === 1 && c.naipe === 'espadas') return 14;
  if (c.n === 1 && c.naipe === 'bastos') return 13;
  if (c.n === 7 && c.naipe === 'espadas') return 12;
  if (c.n === 7 && c.naipe === 'ouros') return 11;
  return { 3: 10, 2: 9, 1: 8, 12: 7, 11: 6, 10: 5, 7: 4, 6: 3, 5: 2, 4: 1 }[c.n];
}
const valorEnvido = (c) => (c.n >= 10 ? 0 : c.n);
function pontosEnvido(cartas) {
  let melhor = Math.max(...cartas.map(valorEnvido));
  for (let i = 0; i < cartas.length; i++) {
    for (let k = i + 1; k < cartas.length; k++) {
      if (cartas[i].naipe === cartas[k].naipe) melhor = Math.max(melhor, 20 + valorEnvido(cartas[i]) + valorEnvido(cartas[k]));
    }
  }
  return melhor;
}
const temFlor = (cartas) => cartas.length === 3 && cartas.every((c) => c.naipe === cartas[0].naipe);
const pontosFlor = (cartas) => 20 + cartas.reduce((s, c) => s + valorEnvido(c), 0);
function nomeCarta(c) {
  if (c.n === 1 && c.naipe === 'espadas') return 'Espadão';
  if (c.n === 1 && c.naipe === 'bastos') return 'Bastião';
  const n = { 1: 'Ás', 10: 'Sota', 11: 'Cavalo', 12: 'Rei' }[c.n] || String(c.n);
  return `${n} de ${{ espadas: 'espada', bastos: 'basto', ouros: 'ouro', copas: 'copa' }[c.naipe]}`;
}
function baralho() {
  const b = [];
  for (const naipe of NAIPES) for (const n of NUMEROS) b.push({ n, naipe });
  for (let i = b.length - 1; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [b[i], b[k]] = [b[k], b[i]];
  }
  return b;
}

// Vencedor da mão (melhor de 3), ou null se ainda não decidiu
function resultadoMao(vazas, timeMao) {
  const v = vazas.map((x) => x.vencedor);
  const ganhos = { laranja: 0, azul: 0 };
  v.forEach((t) => { if (t) ganhos[t]++; });
  if (ganhos.laranja >= 2) return 'laranja';
  if (ganhos.azul >= 2) return 'azul';
  if (v.length >= 2) {
    if (v[0] === null && v[1] !== null) return v[1];   // primeira empatou: quem fez a segunda leva
    if (v[0] !== null && v[1] === null) return v[0];   // segunda empatou: quem fez a primeira leva
  }
  if (v.length === 3) {
    if (v[2] === null) return v[0] || v[1] || timeMao; // terceira empatou: quem fez a primeira (ou o mão)
    return v[2];
  }
  return null;
}

function valorEnvidoAceito(chamadas, falta) {
  if (chamadas[chamadas.length - 1] === 'falta') return falta;
  return chamadas.reduce((s, c) => s + (c === 'real' ? 3 : 2), 0);
}
function valorEnvidoRecusado(chamadas) {
  if (chamadas.length === 1) return 1;
  return chamadas.slice(0, -1).reduce((s, c) => s + (c === 'real' ? 3 : 2), 0);
}

// ---------- Partida ----------
function membrosDoTime(j, time) {
  return [...j.times].filter(([id, t]) => t === time && j.ctx.naSala(id)).map(([id]) => id);
}
const timeDe = (j, id) => j.times.get(id);
// nome de quem está sentado (mesmo que tenha caído da sala)
const nomeDe = (j, id) => (j.ctx.naSala(id) ? j.ctx.nome(id) : (j.nomes && j.nomes.get(id)) || j.ctx.nome(id));

// Quem caiu e voltou (internet piscou) pega o lugar de volta, com as mesmas cartas
function substituir(j, velho, novo) {
  const k = j.assentos.indexOf(velho);
  if (k < 0) return;
  j.assentos[k] = novo;
  j.times.set(novo, j.times.get(velho));
  j.times.delete(velho);
  j.nomes.set(novo, j.nomes.get(velho));
  j.nomes.delete(velho);
  const m = j.mao;
  if (m) {
    const trocaMapa = (mapa) => { if (mapa.has(velho)) { mapa.set(novo, mapa.get(velho)); mapa.delete(velho); } };
    trocaMapa(m.cartas);
    trocaMapa(m.originais);
    if (m.jogaramPrimeira.delete(velho)) m.jogaramPrimeira.add(novo);
    if (m.vez === velho) m.vez = novo;
    for (const p of [m.pedido, m.pedidoSuspenso]) if (p && p.por === velho) p.por = novo;
    for (const x of m.jogadas) if (x.id === velho) x.id = novo;
    for (const v of m.vazas) {
      if (v.quem === velho) v.quem = novo;
      for (const x of v.cartas) if (x.id === velho) x.id = novo;
    }
  }
  for (const f of j.falas) if (f.id === velho) f.id = novo;
}
const ordemDaMao = (j) => j.assentos.map((_, k) => j.assentos[(j.maoIdx + k) % j.assentos.length]);
// O PÉ de cada time é o último do time a jogar nesta mão. Em dupla e trio, só o pé pede e responde
// o envido (os parceiros avisam os pontos com os sinais). Em 1x1 cada um é o próprio pé.
// Se o pé caiu da sala, o último do time que ainda está na sala faz esse papel.
function peDoTime(j, time) {
  const ordem = ordemDaMao(j).filter((id) => timeDe(j, id) === time);
  const presentes = ordem.filter((id) => j.ctx.naSala(id));
  const lista = presentes.length ? presentes : ordem;
  return lista[lista.length - 1] || null;
}
const ehPe = (j, id) => j.assentos.length <= 2 || peDoTime(j, timeDe(j, id)) === id;

function falar(j, id, tipo, texto, soTime) {
  const agora = Date.now();
  j.falas = j.falas.filter((f) => f.ate > agora);
  j.falas.push({ id, tipo, texto: texto || sortear(FALAS[tipo] || [tipo]), ate: agora + (soTime ? 4500 : 3200), soTime: soTime || null });
  if (!soTime) j.ctx.evento('truco-fala', { id, tipo });
}
function registrar(j, texto) {
  j.log.push(texto);
  if (j.log.length > 10) j.log.shift();
}

function limparTimer(j) {
  clearTimeout(j.timer);
  j.timer = null;
}

// Decide quanto tempo o jogador da vez (ou o time que precisa responder) tem
function agendar(j) {
  limparTimer(j);
  j.prazo = 0;
  const m = j.mao;
  if (j.fase !== 'jogando' || !m || m.fim) return;
  let ms;
  let acao;
  if (m.pedido) {
    const quem = j.assentos.filter((id) => timeDe(j, id) === m.pedido.alvo);
    const presente = quem.some((id) => j.ctx.naSala(id));
    ms = presente ? Math.min(25, j.opcoes.tempo) * 1000 : 1500;
    acao = () => {
      const pe = m.pedido.tipo === 'envido' ? peDoTime(j, m.pedido.alvo) : null;
      const resp = (pe && j.ctx.naSala(pe) && pe) || quem.find((id) => j.ctx.naSala(id)) || quem[0];
      responder(j, resp, 'naoquero', true);
      j.ctx.enviar();
    };
  } else {
    if (!j.assentos.some((id) => j.ctx.naSala(id))) return; // todo mundo saiu: espera
    ms = j.ctx.naSala(m.vez) ? j.opcoes.tempo * 1000 : 1500;
    acao = () => {
      const cartas = m.cartas.get(m.vez);
      let pior = 0;
      cartas.forEach((c, i) => { if (forca(c) < forca(cartas[pior])) pior = i; });
      jogarCarta(j, m.vez, pior, true);
      j.ctx.enviar();
    };
  }
  j.prazo = Date.now() + ms;
  j.timer = setTimeout(() => { try { acao(); } catch (e) { console.error('truco', e); } }, ms);
}

function novaMao(j) {
  if (j.fase !== 'jogando') return;
  const b = baralho();
  const cartas = new Map();
  const originais = new Map();
  for (const id of j.assentos) {
    const mao = [b.pop(), b.pop(), b.pop()];
    cartas.set(id, mao);
    originais.set(id, mao.slice());
  }
  j.numMao++;
  j.mao = {
    cartas, originais,
    jogadas: [], vazas: [], ultimaVaza: null,
    vez: j.assentos[j.maoIdx],
    truco: { nivel: 0, valor: 1, dono: null },
    pedido: null, pedidoSuspenso: null,
    envido: { feito: false, resultado: null },
    flor: { resolvida: false, resultado: null },
    jogaramPrimeira: new Set(),
    fim: null,
  };
  registrar(j, `Mão ${j.numMao}: ${nomeDe(j, j.mao.vez)} é mão`);
  j.ctx.evento('truco-embaralhar', {});
  agendar(j);
}

function pontuar(j, time, pontos, motivo) {
  j.placar[time] += pontos;
  registrar(j, `${NOME_TIME[time]} +${pontos} (${motivo})`);
  j.ctx.evento('truco-ponto', { time, pontos, motivo });
  if (j.placar[time] >= j.opcoes.pontos) {
    j.placar[time] = Math.min(j.placar[time], j.opcoes.pontos);
    terminarPartida(j, time);
    return true;
  }
  return false;
}

function terminarPartida(j, time) {
  limparTimer(j);
  j.fase = 'fim';
  j.vencedor = time;
  if (j.mao) j.mao.fim = j.mao.fim || { vencedor: time, pontos: 0, motivo: 'fim da partida' };
  const nomes = j.assentos.filter((id) => timeDe(j, id) === time).map((id) => nomeDe(j, id));
  j.ctx.aviso(`Time ${NOME_TIME[time]} (${nomes.join(', ')}) venceu o Truco por ${j.placar.laranja} x ${j.placar.azul}!`, 'trophy');
  j.ctx.vitoria(j.assentos.filter((id) => timeDe(j, id) === time));
  j.ctx.evento('truco-fim', { vencedor: time });
}

function terminarMao(j, vencedor, pontos, motivo) {
  const m = j.mao;
  if (!m || m.fim) return;
  limparTimer(j);
  m.fim = { vencedor, pontos, motivo };
  m.pedido = null;
  m.pedidoSuspenso = null;
  j.ctx.evento('truco-mao', { vencedor, pontos, motivo });
  if (pontuar(j, vencedor, pontos, motivo)) return;
  j.maoIdx = (j.maoIdx + 1) % j.assentos.length;
  j.timer = setTimeout(() => { novaMao(j); j.ctx.enviar(); }, 3800);
}

// ---------- Jogadas ----------
function podeFlor(j, id) {
  const m = j.mao;
  if (!j.opcoes.flor || !m || m.fim || m.flor.resolvida || m.vazas.length > 0 || m.jogaramPrimeira.has(id)) return false;
  if (!temFlor(m.originais.get(id))) return false;
  if (m.pedido) return m.pedido.alvo === timeDe(j, id) && (m.pedido.tipo === 'envido' || m.pedido.nivel === 1);
  return m.vez === id;
}
function podeEnvido(j, id) {
  const m = j.mao;
  if (!m || m.fim || m.envido.feito || m.flor.resolvida || m.vazas.length > 0 || m.truco.nivel > 0) return false;
  if (m.jogaramPrimeira.has(id)) return false;
  if (j.opcoes.flor && temFlor(m.originais.get(id))) return false; // quem tem flor canta flor (não pede envido)
  if (!ehPe(j, id)) return false; // em dupla e trio, só o pé pede envido
  return true;
}
function podeTrucar(j, id) {
  const m = j.mao;
  return !!m && !m.fim && !m.pedido && m.vez === id && m.truco.nivel < 3 && (m.truco.dono === null || m.truco.dono === timeDe(j, id));
}

function acoesDe(j, id) {
  const m = j.mao;
  const a = [];
  if (j.fase !== 'jogando' || !m || m.fim || !j.assentos.includes(id)) return a;
  const time = timeDe(j, id);
  const p = m.pedido;
  if (p) {
    if (p.alvo !== time) return a;
    // envido: quem responde pelo time é o pé (mas quem tem flor ainda pode cantar a flor, que anula o envido)
    if (p.tipo === 'envido' && !ehPe(j, id)) {
      if (podeFlor(j, id)) a.push('flor');
      return a;
    }
    a.push('quero', 'naoquero');
    if (p.tipo === 'truco') {
      if (p.nivel < 3) a.push(p.nivel === 1 ? 'retruco' : 'vale4');
      if (p.nivel === 1 && !m.pedidoSuspenso && podeEnvido(j, id)) a.push('envido', 'real', 'falta');
    } else {
      const ch = p.chamadas;
      const ultima = ch[ch.length - 1];
      if (ultima !== 'falta') {
        if (ch.length === 1 && ultima === 'envido') a.push('envido');
        if (!ch.includes('real')) a.push('real');
        a.push('falta');
      }
    }
    if (podeFlor(j, id)) a.push('flor');
    return a;
  }
  if (m.vez !== id) return a;
  a.push('jogar', 'mazo');
  if (podeTrucar(j, id)) a.push(['truco', 'retruco', 'vale4'][m.truco.nivel]);
  if (podeEnvido(j, id)) a.push('envido', 'real', 'falta');
  if (podeFlor(j, id)) a.push('flor');
  return a;
}

function proximoAssento(j, id) {
  const k = j.assentos.indexOf(id);
  return j.assentos[(k + 1) % j.assentos.length];
}

function resolverFlor(j) {
  const m = j.mao;
  if (m.flor.resolvida) return false;
  m.flor.resolvida = true;
  m.envido.feito = true;
  const comFlor = ordemDaMao(j).filter((id) => temFlor(m.originais.get(id)));
  if (!comFlor.length) return false;
  comFlor.forEach((id, k) => falar(j, id, k > 0 && timeDe(j, id) !== timeDe(j, comFlor[0]) ? 'contraflor' : 'flor'));
  const times = [...new Set(comFlor.map((id) => timeDe(j, id)))];
  const melhor = {};
  for (const id of comFlor) {
    const t = timeDe(j, id);
    const pts = pontosFlor(m.originais.get(id));
    if (!melhor[t] || pts > melhor[t].pts) melhor[t] = { id, nome: nomeDe(j, id), pts };
  }
  if (times.length === 1) {
    m.flor.resultado = { vencedor: times[0], pontos: 3, melhor };
    return pontuar(j, times[0], 3, 'flor');
  }
  const timeMao = timeDe(j, j.assentos[j.maoIdx]);
  let venc = melhor.laranja.pts > melhor.azul.pts ? 'laranja' : melhor.azul.pts > melhor.laranja.pts ? 'azul' : timeMao;
  m.flor.resultado = { vencedor: venc, pontos: 6, melhor };
  return pontuar(j, venc, 6, `flor contra flor (${melhor.laranja.pts} x ${melhor.azul.pts})`);
}

function florNaMesa(j) {
  return j.opcoes.flor && j.assentos.some((id) => temFlor(j.mao.originais.get(id)));
}

function resolverEnvido(j, valor) {
  const m = j.mao;
  const melhor = {};
  for (const id of ordemDaMao(j)) {
    const t = timeDe(j, id);
    const pts = pontosEnvido(m.originais.get(id));
    if (!melhor[t] || pts > melhor[t].pts) melhor[t] = { id, nome: nomeDe(j, id), pts };
  }
  const timeMao = timeDe(j, j.assentos[j.maoIdx]);
  const venc = melhor.laranja.pts > melhor.azul.pts ? 'laranja' : melhor.azul.pts > melhor.laranja.pts ? 'azul' : timeMao;
  m.envido.feito = true;
  m.envido.resultado = { vencedor: venc, pontos: valor, melhor };
  j.ctx.evento('truco-envido', m.envido.resultado);
  return pontuar(j, venc, valor, `envido ${melhor.laranja.pts} x ${melhor.azul.pts}`);
}

function valorFalta(j) {
  return Math.max(1, j.opcoes.pontos - Math.max(j.placar.laranja, j.placar.azul));
}

function jogarCarta(j, id, i, automatico) {
  const m = j.mao;
  if (!m || m.fim || m.pedido || m.vez !== id) return;
  const cartas = m.cartas.get(id);
  if (!Number.isInteger(i) || i < 0 || i >= cartas.length) return;
  // quem tem flor e joga a primeira carta sem cantar: canta automaticamente
  if (m.vazas.length === 0 && !m.jogaramPrimeira.has(id) && j.opcoes.flor && !m.flor.resolvida && temFlor(m.originais.get(id))) {
    if (resolverFlor(j)) return;
  }
  const [carta] = cartas.splice(i, 1);
  m.jogadas.push({ id, carta });
  if (m.vazas.length === 0) m.jogaramPrimeira.add(id);
  if (automatico) registrar(j, `${nomeDe(j, id)} demorou: jogou ${nomeCarta(carta)}`);
  j.ctx.evento('truco-carta', { id, carta });
  if (m.jogadas.length < j.assentos.length) {
    m.vez = proximoAssento(j, id);
    agendar(j);
    return;
  }
  // todos jogaram: quem ganhou a vaza?
  const maior = Math.max(...m.jogadas.map((x) => forca(x.carta)));
  const top = m.jogadas.filter((x) => forca(x.carta) === maior);
  const timesTop = new Set(top.map((x) => timeDe(j, x.id)));
  const vencedor = timesTop.size === 1 ? [...timesTop][0] : null;
  const vaza = { vencedor, quem: vencedor ? top.find((x) => timeDe(j, x.id) === vencedor).id : null, cartas: m.jogadas };
  m.vazas.push(vaza);
  m.ultimaVaza = vaza;
  m.jogadas = [];
  registrar(j, `Vaza ${m.vazas.length}: ${vencedor ? NOME_TIME[vencedor] + ' (' + nomeDe(j, vaza.quem) + ')' : 'empatou (parda)'}`);
  j.ctx.evento('truco-vaza', { vencedor, quem: vaza.quem, n: m.vazas.length });
  const timeMao = timeDe(j, j.assentos[j.maoIdx]);
  const fim = resultadoMao(m.vazas, timeMao);
  if (fim) return terminarMao(j, fim, m.truco.valor, m.truco.nivel ? NOME_TRUCO[m.truco.nivel].toLowerCase() : 'mão simples');
  m.vez = vaza.quem || j.assentos[j.maoIdx];
  agendar(j);
}

function chamarTruco(j, id) {
  if (!podeTrucar(j, id)) return;
  const m = j.mao;
  const nivel = m.truco.nivel + 1;
  const time = timeDe(j, id);
  m.pedido = { tipo: 'truco', nivel, por: id, time, alvo: outro(time) };
  falar(j, id, ['', 'truco', 'retruco', 'vale4'][nivel]);
  registrar(j, `${nomeDe(j, id)} pediu ${NOME_TRUCO[nivel]}`);
  agendar(j);
}

function chamarEnvido(j, id, tipo) {
  const m = j.mao;
  if (!m || m.pedido || m.vez !== id || !podeEnvido(j, id)) return;
  const time = timeDe(j, id);
  falar(j, id, tipo);
  registrar(j, `${nomeDe(j, id)} cantou ${NOME_ENVIDO[tipo]}`);
  if (florNaMesa(j)) { // a flor mata o envido
    if (resolverFlor(j)) return;
    agendar(j);
    return;
  }
  m.pedido = { tipo: 'envido', chamadas: [tipo], por: id, time, alvo: outro(time) };
  agendar(j);
}

function responder(j, id, resp, automatico) {
  const m = j.mao;
  const p = m && m.pedido;
  if (!p || timeDe(j, id) !== p.alvo || m.fim) return;
  const time = timeDe(j, id);
  const permitidas = acoesDe(j, id);
  if (!automatico && !permitidas.includes(resp)) return;
  if (p.tipo === 'truco') {
    if (resp === 'quero') {
      m.truco = { nivel: p.nivel, valor: VALOR_TRUCO[p.nivel], dono: time };
      m.pedido = null;
      falar(j, id, 'quero');
      registrar(j, `${nomeDe(j, id)} quis o ${NOME_TRUCO[p.nivel]}`);
    } else if (resp === 'naoquero') {
      falar(j, id, 'naoquero');
      registrar(j, `${nomeDe(j, id)} não quis o ${NOME_TRUCO[p.nivel]}${automatico ? ' (tempo esgotado)' : ''}`);
      return terminarMao(j, p.time, m.truco.valor, `não quiseram o ${NOME_TRUCO[p.nivel].toLowerCase()}`);
    } else if (resp === 'retruco' || resp === 'vale4') {
      m.truco = { nivel: p.nivel, valor: VALOR_TRUCO[p.nivel], dono: time };
      const nivel = p.nivel + 1;
      m.pedido = { tipo: 'truco', nivel, por: id, time, alvo: p.time };
      falar(j, id, resp);
      registrar(j, `${nomeDe(j, id)} pediu ${NOME_TRUCO[nivel]}`);
    } else if (resp === 'envido' || resp === 'real' || resp === 'falta') {
      // "o envido está primeiro": responde o truco depois
      falar(j, id, resp);
      registrar(j, `${nomeDe(j, id)} cantou ${NOME_ENVIDO[resp]} (o envido está primeiro)`);
      if (florNaMesa(j)) {
        if (resolverFlor(j)) return;
      } else {
        m.pedidoSuspenso = p;
        m.pedido = { tipo: 'envido', chamadas: [resp], por: id, time, alvo: p.time };
      }
    } else if (resp === 'flor') {
      if (resolverFlor(j)) return;
    } else {
      return;
    }
  } else {
    // envido
    const falta = valorFalta(j);
    if (resp === 'quero') {
      falar(j, id, 'quero');
      registrar(j, `${nomeDe(j, id)} quis o envido`);
      m.pedido = m.pedidoSuspenso;
      m.pedidoSuspenso = null;
      if (resolverEnvido(j, valorEnvidoAceito(p.chamadas, falta))) return;
    } else if (resp === 'naoquero') {
      falar(j, id, 'naoquero');
      registrar(j, `${nomeDe(j, id)} não quis o envido${automatico ? ' (tempo esgotado)' : ''}`);
      m.envido.feito = true;
      m.pedido = m.pedidoSuspenso;
      m.pedidoSuspenso = null;
      if (pontuar(j, p.time, valorEnvidoRecusado(p.chamadas), 'envido não querido')) return;
    } else if (resp === 'envido' || resp === 'real' || resp === 'falta') {
      p.chamadas.push(resp);
      p.por = id;
      p.time = time;
      p.alvo = outro(time);
      falar(j, id, resp);
      registrar(j, `${nomeDe(j, id)} cantou ${NOME_ENVIDO[resp]}`);
    } else if (resp === 'flor') {
      m.pedido = m.pedidoSuspenso;
      m.pedidoSuspenso = null;
      if (resolverFlor(j)) return;
    } else {
      return;
    }
  }
  agendar(j);
}

function irAoMazo(j, id) {
  const m = j.mao;
  if (!m || m.fim || m.vez !== id || m.pedido) return;
  const time = timeDe(j, id);
  falar(j, id, 'mazo');
  registrar(j, `${nomeDe(j, id)} foi ao mazo`);
  terminarMao(j, outro(time), m.truco.valor, 'o outro time foi ao mazo');
}

function comecar(j, quem) {
  const l = membrosDoTime(j, 'laranja');
  const a = membrosDoTime(j, 'azul');
  if (!l.length || !a.length) return j.ctx.avisar(quem, 'Cada time precisa de pelo menos uma pessoa.');
  if (l.length !== a.length) return j.ctx.avisar(quem, `Os times precisam ter o mesmo número de pessoas (agora: ${l.length} x ${a.length}).`);
  if (l.length > 3) return j.ctx.avisar(quem, 'O máximo é 3x3 (6 pessoas).');
  // assentos alternados: Brasa, Geada, Brasa, Geada...
  const lm = l.sort(() => Math.random() - 0.5);
  const am = a.sort(() => Math.random() - 0.5);
  j.assentos = [];
  for (let k = 0; k < lm.length; k++) j.assentos.push(lm[k], am[k]);
  j.modo = `${lm.length}x${am.length}`;
  j.nomes = new Map(j.assentos.map((aid) => [aid, j.ctx.nome(aid)]));
  j.placar = { laranja: 0, azul: 0 };
  j.vencedor = null;
  j.log = [];
  j.falas = [];
  j.numMao = 0;
  j.maoIdx = Math.floor(Math.random() * j.assentos.length);
  j.fase = 'jogando';
  j.ctx.aviso(`Começou o Truco Gaúcho ${j.modo}! Partida de ${j.opcoes.pontos} pontos${j.opcoes.flor ? ', com flor' : ', sem flor'}.`, 'cuia');
  novaMao(j);
}

module.exports = {
  nome: 'Truco Gaúcho',

  criar(ctx) {
    return {
      ctx, fase: 'lobby', times: new Map(), assentos: [], modo: '', placar: { laranja: 0, azul: 0 }, vencedor: null,
      opcoes: { pontos: 24, flor: true, tempo: 30 }, nomes: new Map(), mao: null, maoIdx: 0, numMao: 0, falas: [], log: [], timer: null, prazo: 0,
    };
  },

  acao(j, id, acao, d) {
    const noLobby = j.fase === 'lobby' || j.fase === 'fim';
    if (acao === 'time') {
      if (!noLobby) return j.ctx.avisar(id, 'Espere a partida acabar para trocar de time.');
      const t = d.time === 'laranja' || d.time === 'azul' ? d.time : null;
      if (t && membrosDoTime(j, t).filter((x) => x !== id).length >= 3) return j.ctx.avisar(id, 'Esse time já tem 3 pessoas.');
      if (t) j.times.set(id, t);
      else j.times.delete(id);
    } else if (acao === 'embaralhar') {
      if (!noLobby) return;
      const ids = j.ctx.membros().map((m) => m.id).sort(() => Math.random() - 0.5).slice(0, 6);
      j.times.clear();
      ids.forEach((mid, i) => j.times.set(mid, i % 2 === 0 ? 'laranja' : 'azul'));
      j.ctx.aviso(`${nomeDe(j, id)} sorteou os times do truco!`, 'shuffle');
    } else if (acao === 'opcoes') {
      if (!noLobby) return;
      if (PONTOS.includes(Number(d.pontos))) j.opcoes.pontos = Number(d.pontos);
      if (typeof d.flor === 'boolean') j.opcoes.flor = d.flor;
      if (TEMPOS.includes(Number(d.tempo))) j.opcoes.tempo = Number(d.tempo);
    } else if (acao === 'comecar') {
      if (!noLobby) return;
      comecar(j, id);
    } else if (acao === 'novo') {
      if (j.fase !== 'fim') return;
      j.fase = 'lobby';
      j.mao = null;
    } else if (acao === 'jogar') {
      if (j.fase !== 'jogando') return;
      jogarCarta(j, id, Number(d.i));
    } else if (acao === 'truco' || acao === 'retruco' || acao === 'vale4') {
      if (j.fase !== 'jogando' || !j.mao) return;
      if (j.mao.pedido) responder(j, id, acao);
      else chamarTruco(j, id);
    } else if (acao === 'envido' || acao === 'real' || acao === 'falta') {
      if (j.fase !== 'jogando' || !j.mao) return;
      if (j.mao.pedido) responder(j, id, acao);
      else chamarEnvido(j, id, acao);
    } else if (acao === 'flor') {
      if (j.fase !== 'jogando' || !j.mao || !podeFlor(j, id)) return;
      if (j.mao.pedido) responder(j, id, 'flor');
      else if (!resolverFlor(j)) agendar(j);
    } else if (acao === 'quero' || acao === 'naoquero') {
      if (j.fase !== 'jogando') return;
      responder(j, id, acao);
    } else if (acao === 'mazo') {
      if (j.fase !== 'jogando') return;
      irAoMazo(j, id);
    } else if (acao === 'sinal') {
      if (j.fase !== 'jogando' || !SINAIS[d.s] || !j.assentos.includes(id)) return;
      const agora = Date.now();
      j.ultimoSinal = j.ultimoSinal || new Map();
      if (agora - (j.ultimoSinal.get(id) || 0) < 1500) return;
      j.ultimoSinal.set(id, agora);
      falar(j, id, 'sinal', SINAIS[d.s], timeDe(j, id));
      for (const par of j.assentos) if (par !== id && timeDe(j, par) === timeDe(j, id)) j.ctx.eventoPara(par, 'truco-sinal', { id });
    } else {
      return;
    }
    j.ctx.enviar();
  },

  sair(j, id) {
    if (j.fase === 'jogando' && j.assentos.includes(id)) {
      registrar(j, `${nomeDe(j, id)} saiu da sala (as jogadas dele serão automáticas)`);
      agendar(j);
    }
  },

  entrou(j, id) {
    if (j.fase !== 'jogando') return;
    const nome = String(j.ctx.nome(id)).toLowerCase();
    const velho = j.assentos.find((aid) => !j.ctx.naSala(aid) && String(j.nomes.get(aid) || '').toLowerCase() === nome);
    if (velho) {
      substituir(j, velho, id);
      registrar(j, `${nomeDe(j, id)} voltou para a mesa`);
    }
    agendar(j);
  },

  participantes(j) {
    return j.fase === 'jogando' ? j.assentos.slice() : [];
  },

  destruir(j) {
    limparTimer(j);
  },

  visao(j, id) {
    const m = j.mao;
    const agora = Date.now();
    const meuTime = timeDe(j, id) || null;
    const sentado = j.assentos.includes(id);
    const minhas = sentado && m ? m.cartas.get(id) : [];
    const originais = sentado && m ? m.originais.get(id) : null;
    const mostrarFinal = m && m.fim;
    return {
      fase: j.fase,
      opcoes: j.opcoes,
      escolhas: { pontos: PONTOS, tempos: TEMPOS, sinais: SINAIS },
      nomesTimes: NOME_TIME,
      meuTime,
      sentado,
      modo: j.modo,
      jogadores: j.ctx.membros().map((p) => ({ id: p.id, nome: p.nome, time: timeDe(j, p.id) || null })),
      assentos: j.assentos.map((aid, k) => ({
        id: aid, nome: nomeDe(j, aid), time: timeDe(j, aid), ausente: !j.ctx.naSala(aid),
        cartas: m ? m.cartas.get(aid).length : 0, mao: k === j.maoIdx,
        pe: !!m && j.assentos.length > 2 && peDoTime(j, timeDe(j, aid)) === aid,
      })),
      // em dupla e trio: quem é o pé do meu time (quem pede e responde o envido)
      peDoMeuTime: sentado && m && j.assentos.length > 2 ? (() => { const pid = peDoTime(j, meuTime); return pid ? { id: pid, nome: nomeDe(j, pid) } : null; })() : null,
      placar: j.placar,
      vencedor: j.vencedor,
      numMao: j.numMao,
      prazo: j.prazo,
      tempo: j.opcoes.tempo,
      minhasCartas: (minhas || []).map((c) => ({ ...c, forca: forca(c), nome: nomeCarta(c) })),
      meuEnvido: originais ? pontosEnvido(originais) : null,
      minhaFlor: originais && j.opcoes.flor && temFlor(originais) ? pontosFlor(originais) : null,
      mao: m ? {
        vez: m.fim ? null : m.vez,
        jogadas: m.jogadas.map((x) => ({ id: x.id, carta: x.carta })),
        ultimaVaza: m.ultimaVaza ? { vencedor: m.ultimaVaza.vencedor, quem: m.ultimaVaza.quem, cartas: m.ultimaVaza.cartas } : null,
        vazas: m.vazas.map((v) => ({ vencedor: v.vencedor, quem: v.quem })),
        truco: m.truco,
        pedido: m.pedido ? { ...m.pedido, porNome: nomeDe(j, m.pedido.por), valorFalta: valorFalta(j) } : null,
        suspenso: !!m.pedidoSuspenso,
        envido: m.envido,
        flor: m.flor,
        fim: m.fim,
        // no fim da mão, mostra as cartas que sobraram na mão de todo mundo
        sobras: mostrarFinal ? j.assentos.map((aid) => ({ id: aid, cartas: m.cartas.get(aid) })) : null,
      } : null,
      acoes: acoesDe(j, id),
      falas: j.falas.filter((f) => f.ate > agora && (!f.soTime || f.soTime === meuTime)).map((f) => ({ id: f.id, tipo: f.tipo, texto: f.texto, ate: f.ate, sinal: !!f.soTime })),
      log: j.log.slice(-8),
    };
  },
};

// usado só nos testes automáticos
module.exports._teste = { forca, pontosEnvido, temFlor, pontosFlor, resultadoMao, valorEnvidoAceito, valorEnvidoRecusado, nomeCarta, acoesDe, peDoTime };
