'use strict';
// Ponte de voz: quando a internet de dois amigos não deixa um computador falar direto com o outro, a voz
// (e a câmera e a tela) deles passa por aqui. Quem conversa com a ponte são os próprios navegadores, que já
// vêm sabendo usar pontes assim (o nome técnico é TURN, RFC 5766/8656).
//
// - Ela atende na mesma porta do site: o link .srv.us entrega qualquer tipo de conexão, não só páginas.
// - O som e a imagem já saem do navegador criptografados. A ponte só repassa, não consegue ouvir nem ver.
// - Só usa quem está logado: cada um recebe um usuário e uma senha da ponte ao entrar.
// - Ela só liga pessoas da ponte entre si, ou uma delas ao navegador deste mesmo computador. Não dá para
//   usar a ponte para chegar em nenhum outro lugar da internet ou da sua casa.

const crypto = require('crypto');
const dgram = require('dgram');
const os = require('os');

const COOKIE = 0x2112a442; // todo recado do padrão começa com este número
const NOME = 'distopia-bolastica';
const TIPO = { binding: 0x001, allocate: 0x003, refresh: 0x004, send: 0x016, data: 0x017, permissao: 0x008, canal: 0x009 };
const SUCESSO = 0x100, ERRO = 0x110;
const A = { usuario: 0x06, integridade: 0x08, erro: 0x09, canal: 0x0c, duracao: 0x0d, amigo: 0x12, dados: 0x13, reino: 0x14, nonce: 0x15, ponte: 0x16, familia: 0x17, transporte: 0x19, voce: 0x20 };

const POR_PESSOA = 60, AO_TODO = 400;      // quantas conexões na ponte
const FILA_CHEIA = 32 * 1024;              // acima disto a internet de quem recebe está apertada: larga o vídeo e mantém a voz
const FILA_ESTOURADA = 192 * 1024;         // acima disto larga tudo, senão o atraso só cresce
const PACOTE_DE_VOZ = 400;                 // pacotes de voz são pequenos; os de vídeo passam de 1000 bytes

// ---------- Montar e ler os recados do padrão ----------
function atributo(tipo, valor) {
  const b = Buffer.alloc(4 + Math.ceil(valor.length / 4) * 4);
  b.writeUInt16BE(tipo, 0);
  b.writeUInt16BE(valor.length, 2);
  valor.copy(b, 4);
  return b;
}
const numero = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
function endereco({ ip, porta }) { // o padrão manda "embaralhar" o endereço com o COOKIE
  const b = Buffer.alloc(8);
  b[1] = 1;
  b.writeUInt16BE(porta ^ (COOKIE >>> 16), 2);
  b.writeUInt32BE((ip.split('.').reduce((n, p) => n * 256 + Number(p), 0) ^ COOKIE) >>> 0, 4);
  return b;
}
function lerEndereco(b) {
  if (!b || b.length !== 8 || b[1] !== 1) return null; // só IPv4
  const n = (b.readUInt32BE(4) ^ COOKIE) >>> 0;
  return { ip: [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.'), porta: b.readUInt16BE(2) ^ (COOKIE >>> 16) };
}
function montar(tipo, transacao, atributos, chave) {
  const corpo = Buffer.concat(atributos);
  const cab = Buffer.alloc(20);
  cab.writeUInt16BE(tipo, 0);
  cab.writeUInt32BE(COOKIE, 4);
  transacao.copy(cab, 8);
  cab.writeUInt16BE(corpo.length + (chave ? 24 : 0), 2);
  if (!chave) return Buffer.concat([cab, corpo]);
  const assinatura = crypto.createHmac('sha1', chave).update(cab).update(corpo).digest();
  return Buffer.concat([cab, corpo, atributo(A.integridade, assinatura)]);
}
function ler(b) { // devolve null se o recado estiver estragado
  if (b.readUInt32BE(4) !== COOKIE) return null;
  const r = { tipo: b.readUInt16BE(0), transacao: b.subarray(8, 20), at: new Map(), assinadoAte: 0 };
  for (let i = 20; i < b.length;) {
    if (i + 4 > b.length) return null;
    const tipo = b.readUInt16BE(i), tam = b.readUInt16BE(i + 2);
    if (i + 4 + tam > b.length) return null;
    if (tipo === A.integridade) r.assinadoAte = i;
    if (!r.at.has(tipo) && (!r.assinadoAte || tipo === A.integridade)) r.at.set(tipo, b.subarray(i + 4, i + 4 + tam)); // depois da assinatura nada vale
    i += 4 + Math.ceil(tam / 4) * 4;
  }
  return r;
}
const texto = (b) => (b ? b.toString('utf8') : '');

module.exports = function criarPonte() {
  const segredo = crypto.randomBytes(32);
  const conexoes = new Map(); // porta na ponte -> conexão
  let ipDaqui = null, ipsDaqui = new Set();

  // ---------- Quem é este computador na rede ----------
  function verIps() {
    ipsDaqui = new Set(['127.0.0.1']);
    for (const placa of Object.values(os.networkInterfaces())) for (const e of placa || []) if (e.family === 'IPv4' || e.family === 4) ipsDaqui.add(e.address);
    const s = dgram.createSocket('udp4'); // não manda nada: só pergunta ao sistema por qual placa a internet sai
    s.on('error', () => s.close());
    s.connect(53, '8.8.8.8', () => { ipDaqui = s.address().address; s.close(); });
  }
  verIps();
  setInterval(verIps, 60000).unref();

  // ---------- Senhas: cada pessoa logada recebe a sua ----------
  const senhaDe = (usuario) => crypto.createHmac('sha256', segredo).update(usuario).digest('base64url').slice(0, 32);
  function acesso(conta) {
    const usuario = `${String(conta).replace(/[^\w-]/g, '')}.${crypto.randomBytes(6).toString('hex')}`;
    return { username: usuario, credential: senhaDe(usuario) };
  }

  // ---------- Uma conexão de navegador com a ponte ----------
  function atender(tcp) {
    const c = { tcp, nonce: crypto.randomBytes(12).toString('hex'), usuario: null, chave: null, porta: null, udp: null, permitidos: new Set(), canais: new Map(), canalDe: new Map(), locais: new Set(), prazo: null };
    let resto = null;
    tcp.setNoDelay(true);
    tcp.setKeepAlive(true, 30000);
    tcp.setTimeout(0);
    tcp.on('error', () => tcp.destroy());
    tcp.on('end', () => tcp.destroy()); // o outro lado desligou
    tcp.on('close', () => fechar(c));
    c.prazo = setTimeout(() => tcp.destroy(), 20000); // conectou e não pediu nada: tchau
    tcp.on('data', (d) => {
      let b = resto ? Buffer.concat([resto, d]) : d;
      while (b.length >= 4) {
        const tam = b.readUInt16BE(2);
        const canal = b[0] >> 6 === 1; // 01 = dados de um canal; 00 = recado
        if (!canal && b[0] >> 6 !== 0) return tcp.destroy();
        const total = canal ? 4 + Math.ceil(tam / 4) * 4 : 20 + tam;
        if (b.length < total) break;
        if (canal) mandarPara(c, c.canais.get(b.readUInt16BE(0)), b.subarray(4, 4 + tam));
        else if (!recado(c, b.subarray(0, total))) return tcp.destroy();
        b = b.subarray(total);
      }
      resto = b.length ? Buffer.from(b) : null;
    });
    tcp.resume();
  }
  function fechar(c) {
    clearTimeout(c.prazo);
    if (c.porta) conexoes.delete(c.porta);
    if (c.udp) { try { c.udp.close(); } catch { /* já fechou */ } }
    c.porta = c.udp = null;
  }

  function recado(c, b) {
    const m = ler(b);
    if (!m) return false;
    const responder = (tipo, atributos, assinado = true) => c.tcp.write(montar(m.tipo | tipo, m.transacao, atributos, assinado ? c.chave : null));
    const negar = (codigo, motivo, mais = []) => { responder(ERRO, [atributo(A.erro, Buffer.concat([Buffer.from([0, 0, Math.floor(codigo / 100), codigo % 100]), Buffer.from(motivo)])), ...mais], codigo !== 401 && codigo !== 438); return true; };

    if (m.tipo === TIPO.binding) { responder(SUCESSO, [atributo(A.voce, endereco(meuEndereco(c)))], false); return true; }
    if (m.tipo === TIPO.send) {
      const amigo = lerEndereco(m.at.get(A.amigo)), dados = m.at.get(A.dados);
      if (amigo && dados && c.permitidos.has(amigo.ip)) mandarPara(c, amigo, dados);
      return true;
    }
    if (![TIPO.allocate, TIPO.refresh, TIPO.permissao, TIPO.canal].includes(m.tipo)) return true; // não é para nós

    // daqui para baixo precisa da senha
    const desafio = [atributo(A.reino, Buffer.from(NOME)), atributo(A.nonce, Buffer.from(c.nonce))];
    if (!m.assinadoAte) return negar(401, 'Unauthorized', desafio);
    if (texto(m.at.get(A.nonce)) !== c.nonce) return negar(438, 'Stale Nonce', desafio);
    const usuario = texto(m.at.get(A.usuario));
    const chave = crypto.createHash('md5').update(`${usuario}:${NOME}:${senhaDe(usuario)}`).digest();
    const conferido = Buffer.from(b.subarray(0, m.assinadoAte)); // a assinatura vale até o começo dela mesma
    conferido.writeUInt16BE(m.assinadoAte + 4, 2);
    const certa = crypto.createHmac('sha1', chave).update(conferido).digest();
    const veio = m.at.get(A.integridade);
    if (veio.length !== 20 || !crypto.timingSafeEqual(certa, veio) || (c.usuario && c.usuario !== usuario)) return negar(401, 'Unauthorized', desafio);
    c.chave = chave;

    if (m.tipo === TIPO.allocate) {
      if (c.porta || c.abrindo) return negar(437, 'Allocation Mismatch');
      const transporte = m.at.get(A.transporte), familia = m.at.get(A.familia);
      if (!transporte || transporte[0] !== 17) return negar(442, 'Unsupported Transport Protocol');
      if (familia && familia[0] !== 1) return negar(440, 'Address Family not Supported');
      const conta = usuario.split('.')[0];
      if (!ipDaqui || conexoes.size >= AO_TODO || [...conexoes.values()].filter((o) => o.usuario.split('.')[0] === conta).length >= POR_PESSOA) return negar(486, 'Allocation Quota Reached');
      const transacao = Buffer.from(m.transacao);
      c.abrindo = true;
      c.usuario = usuario;
      const ip = ipDaqui;
      const udp = dgram.createSocket('udp4');
      udp.on('error', () => { if (c.udp) c.tcp.destroy(); else { c.abrindo = false; negar(508, 'Insufficient Capacity'); } });
      udp.bind(0, ip, () => {
        c.abrindo = false;
        if (c.tcp.destroyed) return udp.close();
        c.udp = udp;
        c.ip = ip;
        c.porta = udp.address().port;
        conexoes.set(c.porta, c);
        renovar(c, 600);
        c.tcp.write(montar(TIPO.allocate | SUCESSO, transacao, [atributo(A.ponte, endereco(c)), atributo(A.voce, endereco(meuEndereco(c))), atributo(A.duracao, numero(600))], c.chave));
      });
      // só o navegador deste mesmo computador fala com a ponte por aqui
      udp.on('message', (dados, de) => {
        if (!ipsDaqui.has(de.address)) return;
        const quem = { ip: de.address, porta: de.port };
        c.locais.add(quem.ip + ':' + quem.porta);
        entregar(c, quem, dados);
      });
      return true;
    }
    if (!c.porta) return negar(437, 'Allocation Mismatch');
    if (m.tipo === TIPO.refresh) {
      const pedido = m.at.get(A.duracao);
      const seg = pedido && pedido.length === 4 ? Math.min(pedido.readUInt32BE(0), 3600) : 600;
      responder(SUCESSO, [atributo(A.duracao, numero(seg))]);
      if (seg) renovar(c, seg); else fechar(c);
      return true;
    }
    const amigo = lerEndereco(m.at.get(A.amigo));
    if (!amigo) return negar(m.at.has(A.amigo) ? 443 : 400, m.at.has(A.amigo) ? 'Peer Address Family Mismatch' : 'Bad Request');
    if (m.tipo === TIPO.canal) {
      const n = m.at.get(A.canal) ? m.at.get(A.canal).readUInt16BE(0) : 0;
      const nome = amigo.ip + ':' + amigo.porta;
      const antes = c.canais.get(n);
      if (n < 0x4000 || n > 0x7ffe || (antes && antes.ip + ':' + antes.porta !== nome) || (c.canalDe.has(nome) && c.canalDe.get(nome) !== n)) return negar(400, 'Bad Request');
      c.canais.set(n, amigo);
      c.canalDe.set(nome, n);
    }
    c.permitidos.add(amigo.ip);
    responder(SUCESSO, []);
    return true;
  }
  function renovar(c, seg) {
    clearTimeout(c.prazo);
    c.prazo = setTimeout(() => c.tcp.destroy(), (seg + 60) * 1000);
  }
  const meuEndereco = (c) => ({ ip: String(c.tcp.remoteAddress || '').replace('::ffff:', '').match(/^\d+\.\d+\.\d+\.\d+$/)?.[0] || '127.0.0.1', porta: c.tcp.remotePort || 1024 });

  // ---------- Repassar ----------
  function mandarPara(c, amigo, dados) {
    if (!amigo || !c.porta || !dados.length) return;
    const outro = amigo.ip === c.ip ? conexoes.get(amigo.porta) : null;
    if (outro) { if (outro.permitidos.has(c.ip)) entregar(outro, c, dados); return; }
    // navegador deste computador: só depois que ele mesmo chamou primeiro
    if (c.locais.has(amigo.ip + ':' + amigo.porta)) c.udp.send(dados, amigo.porta, amigo.ip, () => {});
  }
  function entregar(c, de, dados) {
    const fila = c.tcp.writableLength;
    if (fila > FILA_ESTOURADA || (fila > FILA_CHEIA && dados.length > PACOTE_DE_VOZ)) return;
    const n = c.canalDe.get(de.ip + ':' + de.porta);
    if (n) {
      const b = Buffer.alloc(4 + Math.ceil(dados.length / 4) * 4);
      b.writeUInt16BE(n, 0);
      b.writeUInt16BE(dados.length, 2);
      dados.copy(b, 4);
      c.tcp.write(b);
    } else c.tcp.write(montar(TIPO.data, crypto.randomBytes(12), [atributo(A.amigo, endereco(de)), atributo(A.dados, dados)]));
  }

  // ---------- Dividir a porta com o site ----------
  // O primeiro byte diz o que chegou: página começa com letra (GET, POST...), a ponte começa com 0.
  function dividirPorta(servidor) {
    const paraPaginas = servidor.listeners('connection');
    servidor.removeAllListeners('connection');
    servidor.on('connection', (s) => {
      const pagina = () => { for (const f of paraPaginas) f.call(servidor, s); };
      const descartar = () => s.destroy();
      const olhar = () => {
        const primeiro = s.read(1);
        if (primeiro === null) return s.once('readable', olhar);
        clearTimeout(limite);
        s.removeListener('error', descartar);
        s.removeListener('end', descartar);
        s.unshift(primeiro);
        if (primeiro[0] < 2) atender(s); else pagina();
      };
      const limite = setTimeout(descartar, 60000); // abriu e não disse nada
      s.once('error', descartar);
      s.once('end', descartar);
      s.once('close', () => clearTimeout(limite));
      s.once('readable', olhar);
    });
  }

  // Por qual endereço cada navegador chega na ponte, conforme o link que ele usou para abrir o Distopia
  function caminho(host, linkFixo, porta) {
    const nome = String(host || '').toLowerCase().replace(/:\d+$/, '');
    if (nome.endsWith('.srv.us')) return `turns:${nome}:443?transport=tcp`;
    if (nome === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(nome)) return `turn:${nome === 'localhost' ? '127.0.0.1' : nome}:${porta}?transport=tcp`;
    return linkFixo ? `turns:${new URL(linkFixo).hostname}:443?transport=tcp` : null; // Cloudflare e loca.lt só entregam páginas
  }

  return { dividirPorta, acesso, caminho, quantos: () => conexoes.size };
};
