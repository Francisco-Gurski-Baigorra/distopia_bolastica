'use strict';
// CONTAS — cadastro, login, sessões e "esqueci a senha".
// As senhas nunca ficam guardadas: só um resumo embaralhado (scrypt) com sal aleatório.
// Tudo fica em contas.json, na pasta de dados.

const crypto = require('crypto');
const path = require('path');
const express = require('express');

const DIAS_SESSAO = 60;
const MINUTOS_CODIGO = 30;
const RESERVADOS = new Set(['todos', 'everyone', 'here', 'sistema', 'admin', 'servidor']);

const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const chaveUsuario = (u) => String(u || '').normalize('NFC').trim().toLowerCase();
const chaveEmail = (e) => String(e || '').trim().toLowerCase();

function hashSenha(senha, sal) {
  return new Promise((ok, falha) => {
    crypto.scrypt(String(senha).normalize('NFKC'), sal, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, chave) => (err ? falha(err) : ok(chave.toString('hex'))));
  });
}
function igual(a, b) {
  const x = Buffer.from(String(a), 'hex');
  const y = Buffer.from(String(b), 'hex');
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

function validarUsuario(u) {
  const nome = String(u || '').normalize('NFC').trim().replace(/\s+/g, ' ');
  if (nome.length < 2 || nome.length > 24) return { erro: 'O nome de usuário precisa ter de 2 a 24 letras.' };
  if (!/^[\p{L}\p{N} _.-]+$/u.test(nome)) return { erro: 'Use só letras, números, espaço, ponto, traço ou _ no nome de usuário.' };
  if (!/[\p{L}\p{N}]/u.test(nome)) return { erro: 'O nome de usuário precisa ter pelo menos uma letra ou número.' };
  if (RESERVADOS.has(nome.toLowerCase()) || /^bot\b/i.test(nome)) return { erro: 'Esse nome de usuário não pode ser usado.' };
  return { nome };
}
function validarEmail(e) {
  const email = chaveEmail(e);
  if (email.length > 120 || !/^[^\s@"'<>(),;:\\]+@[^\s@"'<>(),;:\\]+\.[a-z]{2,}$/i.test(email)) return { erro: 'Esse e-mail não parece certo.' };
  return { email };
}
function validarSenha(s) {
  const senha = String(s || '');
  if (senha.length < 6) return { erro: 'A senha precisa ter pelo menos 6 caracteres.' };
  if (senha.length > 200) return { erro: 'Essa senha é grande demais.' };
  return { senha };
}
// b***o@gmail.com
function mascararEmail(email) {
  const [nome, dominio] = String(email).split('@');
  if (!dominio) return '***';
  const n = nome.length <= 2 ? nome[0] + '*' : nome[0] + '*'.repeat(Math.min(6, nome.length - 2)) + nome[nome.length - 1];
  return n + '@' + dominio;
}

// Contador de tentativas erradas (por IP e por conta)
function criarLimite(max, minutos) {
  const mapa = new Map();
  return {
    bloqueado(k) {
      const r = mapa.get(k);
      return !!(r && r.ate > Date.now());
    },
    errou(k) {
      const r = mapa.get(k) || { n: 0, ate: 0 };
      if (r.ate && r.ate < Date.now()) { r.n = 0; r.ate = 0; }
      r.n++;
      if (r.n >= max) r.ate = Date.now() + minutos * 60000;
      mapa.set(k, r);
    },
    limpar(k) { mapa.delete(k); },
  };
}

module.exports = function iniciarContas({ pastaDados, senhaDoGrupo, lerJson, salvarJson, email, nomeServidor }) {
  const ARQ = path.join(pastaDados, 'contas.json');
  const banco = lerJson(ARQ, null) || { contas: [], sessoes: [], codigos: [] };
  for (const k of ['contas', 'sessoes', 'codigos']) if (!Array.isArray(banco[k])) banco[k] = [];
  const salvar = () => salvarJson(ARQ, banco);

  const errosLogin = criarLimite(8, 10);       // por IP
  const errosConta = criarLimite(10, 15);      // por conta (protege contra muitos IPs)
  const errosConvite = criarLimite(5, 10);     // senha do grupo errada no cadastro
  const pedidosCodigo = criarLimite(5, 15);    // "esqueci a senha" por IP
  const ouvintes = new Set();                  // avisados quando uma conta perde as sessões

  const acharPorLogin = (login) => {
    const l = String(login || '').trim();
    if (l.includes('@')) return banco.contas.find((c) => c.email === chaveEmail(l));
    return banco.contas.find((c) => c.chave === chaveUsuario(l));
  };
  const publica = (c) => ({ id: c.id, usuario: c.usuario });

  function novaSessao(conta, navegador) {
    const token = crypto.randomBytes(32).toString('base64url');
    const agora = Date.now();
    banco.sessoes.push({ hash: sha(token), contaId: conta.id, criada: agora, usada: agora, ate: agora + DIAS_SESSAO * 86400000, navegador: String(navegador || '').slice(0, 120) });
    // limpa sessões vencidas e deixa no máximo 10 por conta
    banco.sessoes = banco.sessoes.filter((s) => s.ate > agora);
    const minhas = banco.sessoes.filter((s) => s.contaId === conta.id).sort((a, b) => b.usada - a.usada);
    const sobrando = new Set(minhas.slice(10).map((s) => s.hash));
    if (sobrando.size) banco.sessoes = banco.sessoes.filter((s) => !sobrando.has(s.hash));
    conta.ultimoLogin = agora;
    salvar();
    return token;
  }

  function encerrarSessoes(contaId, menosEsta) {
    banco.sessoes = banco.sessoes.filter((s) => s.contaId !== contaId || s.hash === menosEsta);
    salvar();
    for (const f of ouvintes) f(contaId, menosEsta);
  }

  // Confere o "token" guardado no navegador
  function validarSessao(token) {
    if (!token || typeof token !== 'string' || token.length > 100) return null;
    const h = sha(token);
    const s = banco.sessoes.find((x) => x.hash === h);
    if (!s) return null;
    const agora = Date.now();
    if (s.ate < agora) {
      banco.sessoes = banco.sessoes.filter((x) => x !== s);
      salvar();
      return null;
    }
    const conta = banco.contas.find((c) => c.id === s.contaId);
    if (!conta) return null;
    if (agora - s.usada > 3600000) { // renova a validade (no máximo uma gravação por hora)
      s.usada = agora;
      s.ate = agora + DIAS_SESSAO * 86400000;
      salvar();
    }
    return { conta: publica(conta), hashSessao: h };
  }

  function ipDe(req) {
    const h = req.headers;
    return h['cf-connecting-ip'] || (h['x-forwarded-for'] ? String(h['x-forwarded-for']).split(',')[0].trim() : '') || req.socket.remoteAddress || '?';
  }
  const convitoConfere = (s) => {
    const a = Buffer.from(String(s || ''));
    const b = Buffer.from(senhaDoGrupo());
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };

  // ---------- Rotas (o navegador chama antes de conectar) ----------
  const rotas = express.Router();
  rotas.use(express.json({ limit: '10kb' }));
  const responder = (res, status, corpo) => res.status(status).json(corpo);

  rotas.post('/cadastrar', async (req, res) => {
    const ip = ipDe(req);
    if (errosConvite.bloqueado(ip)) return responder(res, 429, { erro: 'Muitas tentativas com a senha do grupo errada. Espere 10 minutos.' });
    const b = req.body || {};
    const u = validarUsuario(b.usuario);
    if (u.erro) return responder(res, 400, { erro: u.erro, campo: 'usuario' });
    const em = validarEmail(b.email);
    if (em.erro) return responder(res, 400, { erro: em.erro, campo: 'email' });
    const se = validarSenha(b.senha);
    if (se.erro) return responder(res, 400, { erro: se.erro, campo: 'senha' });
    if (!convitoConfere(b.convite)) {
      errosConvite.errou(ip);
      return responder(res, 403, { erro: 'A senha do grupo está errada. Peça para quem te chamou.', campo: 'convite' });
    }
    errosConvite.limpar(ip);
    if (banco.contas.some((c) => c.chave === chaveUsuario(u.nome))) return responder(res, 409, { erro: 'Esse nome de usuário já tem dono. Escolha outro.', campo: 'usuario' });
    if (banco.contas.some((c) => c.email === em.email)) return responder(res, 409, { erro: 'Já existe uma conta com esse e-mail. Use "Esqueci a senha" se não lembrar dela.', campo: 'email' });
    const sal = crypto.randomBytes(16).toString('hex');
    const conta = { id: crypto.randomUUID(), usuario: u.nome, chave: chaveUsuario(u.nome), email: em.email, sal, hash: await hashSenha(se.senha, sal), criada: Date.now(), ultimoLogin: 0 };
    // conferência de novo (duas pessoas podem ter clicado ao mesmo tempo)
    if (banco.contas.some((c) => c.chave === conta.chave || c.email === conta.email)) return responder(res, 409, { erro: 'Esse usuário ou e-mail acabou de ser usado. Tente outro.' });
    banco.contas.push(conta);
    const token = novaSessao(conta, req.headers['user-agent']);
    console.log(`  Conta nova: ${conta.usuario}`);
    responder(res, 200, { ok: true, token, usuario: conta.usuario });
  });

  rotas.post('/entrar', async (req, res) => {
    const ip = ipDe(req);
    const b = req.body || {};
    const conta = acharPorLogin(b.login);
    if (errosLogin.bloqueado(ip) || (conta && errosConta.bloqueado(conta.id))) {
      return responder(res, 429, { erro: 'Muitas tentativas erradas. Espere alguns minutos e tente de novo.' });
    }
    // sem conta, faz a mesma conta demorada para não dar pista de quais usuários existem
    const ok = conta
      ? igual(await hashSenha(String(b.senha || ''), conta.sal), conta.hash)
      : (await hashSenha(String(b.senha || ''), '0'.repeat(32)), false);
    if (!ok) {
      errosLogin.errou(ip);
      if (conta) errosConta.errou(conta.id);
      return responder(res, 401, { erro: 'E-mail/usuário ou senha incorretos.' });
    }
    errosLogin.limpar(ip);
    errosConta.limpar(conta.id);
    responder(res, 200, { ok: true, token: novaSessao(conta, req.headers['user-agent']), usuario: conta.usuario });
  });

  rotas.post('/esqueci', async (req, res) => {
    const ip = ipDe(req);
    if (pedidosCodigo.bloqueado(ip)) return responder(res, 429, { erro: 'Muitos pedidos de código. Espere 15 minutos.' });
    pedidosCodigo.errou(ip);
    const conta = acharPorLogin((req.body || {}).login);
    if (!conta) return responder(res, 404, { erro: 'Não achei nenhuma conta com esse e-mail ou usuário.' });
    const anterior = banco.codigos.find((c) => c.contaId === conta.id);
    if (anterior && Date.now() - anterior.criado < 60000) {
      return responder(res, 429, { erro: 'Acabei de mandar um código. Espere um minuto antes de pedir outro.' });
    }
    const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    banco.codigos = banco.codigos.filter((c) => c.contaId !== conta.id && c.ate > Date.now());
    banco.codigos.push({ contaId: conta.id, hash: sha(conta.id + ':' + codigo), criado: Date.now(), ate: Date.now() + MINUTOS_CODIGO * 60000, tentativas: 0 });
    salvar();
    if (email.configurado()) {
      try {
        await email.enviar(conta.email, `Código para trocar a senha · ${nomeServidor()}`,
          `Oi, ${conta.usuario}!\n\nSeu código para criar uma senha nova no ${nomeServidor()} é: ${codigo}\n\nEle vale por ${MINUTOS_CODIGO} minutos.\nSe não foi você que pediu, é só ignorar este e-mail: sua senha continua a mesma.`,
          htmlCodigo(conta.usuario, codigo, nomeServidor()));
        return responder(res, 200, { ok: true, viaEmail: true, destino: mascararEmail(conta.email), minutos: MINUTOS_CODIGO });
      } catch (e) {
        console.error('  Não consegui mandar o e-mail:', e.message);
      }
    }
    // sem e-mail configurado (ou falhou): o código aparece na janela do servidor
    console.log('');
    console.log(`  >>> CÓDIGO PARA ${conta.usuario.toUpperCase()} TROCAR A SENHA: ${codigo}  (vale ${MINUTOS_CODIGO} minutos)`);
    console.log('');
    responder(res, 200, { ok: true, viaEmail: false, minutos: MINUTOS_CODIGO });
  });

  rotas.post('/redefinir', async (req, res) => {
    const b = req.body || {};
    const conta = acharPorLogin(b.login);
    const pedido = conta && banco.codigos.find((c) => c.contaId === conta.id);
    if (!pedido || pedido.ate < Date.now()) return responder(res, 400, { erro: 'Esse código venceu ou não existe. Peça um novo.', campo: 'codigo' });
    const codigo = String(b.codigo || '').replace(/\D/g, '');
    if (!igual(sha(conta.id + ':' + codigo), pedido.hash)) {
      pedido.tentativas++;
      if (pedido.tentativas >= 5) banco.codigos = banco.codigos.filter((c) => c !== pedido);
      salvar();
      return responder(res, 400, { erro: pedido.tentativas >= 5 ? 'Código errado muitas vezes. Peça um novo.' : 'Código errado. Confira no e-mail.', campo: 'codigo' });
    }
    const se = validarSenha(b.senha);
    if (se.erro) return responder(res, 400, { erro: se.erro, campo: 'senha' });
    conta.sal = crypto.randomBytes(16).toString('hex');
    conta.hash = await hashSenha(se.senha, conta.sal);
    banco.codigos = banco.codigos.filter((c) => c !== pedido);
    encerrarSessoes(conta.id); // sai de todos os outros lugares
    errosConta.limpar(conta.id);
    console.log(`  ${conta.usuario} trocou a senha pelo código.`);
    responder(res, 200, { ok: true, token: novaSessao(conta, req.headers['user-agent']), usuario: conta.usuario });
  });

  rotas.post('/sair', (req, res) => {
    const token = (req.body || {}).token;
    if (token) {
      const h = sha(token);
      banco.sessoes = banco.sessoes.filter((s) => s.hash !== h);
      salvar();
    }
    responder(res, 200, { ok: true });
  });

  // ---------- Coisas da conta, com a pessoa já dentro ----------
  async function trocarSenha(contaId, hashSessao, atual, nova) {
    const conta = banco.contas.find((c) => c.id === contaId);
    if (!conta) return { erro: 'Conta não encontrada.' };
    if (errosConta.bloqueado(conta.id)) return { erro: 'Muitas tentativas erradas. Espere alguns minutos.' };
    if (!igual(await hashSenha(String(atual || ''), conta.sal), conta.hash)) {
      errosConta.errou(conta.id);
      return { erro: 'A senha atual está errada.' };
    }
    const se = validarSenha(nova);
    if (se.erro) return { erro: se.erro };
    conta.sal = crypto.randomBytes(16).toString('hex');
    conta.hash = await hashSenha(se.senha, conta.sal);
    encerrarSessoes(conta.id, hashSessao); // continua conectado só aqui
    return { ok: true };
  }

  async function trocarEmail(contaId, senha, novo) {
    const conta = banco.contas.find((c) => c.id === contaId);
    if (!conta) return { erro: 'Conta não encontrada.' };
    if (errosConta.bloqueado(conta.id)) return { erro: 'Muitas tentativas erradas. Espere alguns minutos.' };
    if (!igual(await hashSenha(String(senha || ''), conta.sal), conta.hash)) {
      errosConta.errou(conta.id);
      return { erro: 'A senha está errada.' };
    }
    const em = validarEmail(novo);
    if (em.erro) return { erro: em.erro };
    if (banco.contas.some((c) => c.email === em.email && c.id !== conta.id)) return { erro: 'Já existe outra conta com esse e-mail.' };
    conta.email = em.email;
    salvar();
    return { ok: true, email: conta.email };
  }

  function dados(contaId) {
    const c = banco.contas.find((x) => x.id === contaId);
    return c ? { usuario: c.usuario, email: c.email, criada: c.criada } : null;
  }

  // ----- Comandos do dono do servidor (digitados na janela preta) -----
  function listar() {
    return banco.contas.map((c) => ({ usuario: c.usuario, email: c.email, criada: c.criada, ultimoLogin: c.ultimoLogin }));
  }
  function apagar(login) {
    const conta = acharPorLogin(login);
    if (!conta) return null;
    banco.contas = banco.contas.filter((c) => c !== conta);
    banco.codigos = banco.codigos.filter((c) => c.contaId !== conta.id);
    encerrarSessoes(conta.id);
    return conta.usuario;
  }
  function gerarCodigo(login) {
    const conta = acharPorLogin(login);
    if (!conta) return null;
    const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    banco.codigos = banco.codigos.filter((c) => c.contaId !== conta.id && c.ate > Date.now());
    banco.codigos.push({ contaId: conta.id, hash: sha(conta.id + ':' + codigo), criado: Date.now(), ate: Date.now() + MINUTOS_CODIGO * 60000, tentativas: 0 });
    salvar();
    return { usuario: conta.usuario, codigo, minutos: MINUTOS_CODIGO };
  }

  function sairDaSessao(hashSessao) {
    banco.sessoes = banco.sessoes.filter((s) => s.hash !== hashSessao);
    salvar();
  }

  return {
    rotas, validarSessao, trocarSenha, trocarEmail, dados, sairDaSessao, listar, apagar, gerarCodigo,
    quandoEncerrar: (f) => ouvintes.add(f),
    total: () => banco.contas.length,
  };
};

function htmlCodigo(usuario, codigo, servidor) {
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  return `<!doctype html><html><body style="margin:0;background:#1d1220;font-family:Arial,Helvetica,sans-serif;color:#f3e8ee">
<div style="max-width:460px;margin:0 auto;padding:28px 22px">
  <h1 style="margin:0 0 6px;font-size:22px;color:#ff6fae">${esc(servidor)}</h1>
  <p style="margin:0 0 18px;font-size:15px">Oi, <b>${esc(usuario)}</b>! Use este código para criar uma senha nova:</p>
  <div style="font-size:34px;letter-spacing:8px;font-weight:bold;background:#2a1a2e;border:2px solid #ff6fae;border-radius:14px;padding:16px;text-align:center;color:#f6c344">${esc(codigo)}</div>
  <p style="margin:18px 0 0;font-size:13px;color:#c9b6c3">O código vale por 30 minutos. Se não foi você que pediu, é só ignorar este e-mail: sua senha continua a mesma.</p>
</div></body></html>`;
}
