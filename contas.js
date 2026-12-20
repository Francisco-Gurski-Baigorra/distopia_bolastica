'use strict';
// CONTAS — cadastro e login com nome de usuário e senha.
// As senhas nunca ficam guardadas: só um resumo embaralhado (scrypt) com sal aleatório.
// Tudo fica em contas.json, na pasta de dados.

const crypto = require('crypto');
const path = require('path');
const express = require('express');

const DIAS_SESSAO = 60;
const RESERVADOS = new Set(['todos', 'everyone', 'here', 'sistema', 'admin', 'servidor', 'voce']);

const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
// "Zé", "ze" e "ZE" são o mesmo nome (não pode ter dois)
const chaveUsuario = (u) => String(u || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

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
  if (RESERVADOS.has(chaveUsuario(nome)) || /^bot\b/i.test(nome)) return { erro: 'Esse nome de usuário não pode ser usado.' };
  return { nome };
}
function validarSenha(s) {
  const senha = String(s || '');
  if (senha.length < 4) return { erro: 'A senha precisa ter pelo menos 4 caracteres.' };
  if (senha.length > 200) return { erro: 'Essa senha é grande demais.' };
  return { senha };
}

// Contador de tentativas (por IP e por conta)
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

module.exports = function iniciarContas({ pastaDados, lerJson, salvarJson }) {
  const ARQ = path.join(pastaDados, 'contas.json');
  const banco = lerJson(ARQ, null) || { contas: [], sessoes: [] };
  for (const k of ['contas', 'sessoes']) if (!Array.isArray(banco[k])) banco[k] = [];
  delete banco.codigos; // sobra da versão que tinha "esqueci a senha"
  for (const c of banco.contas) { c.chave = chaveUsuario(c.usuario); delete c.email; }
  const salvar = () => salvarJson(ARQ, banco);
  if (banco.contas.length) salvar();

  const errosLogin = criarLimite(8, 10);     // senha errada, por IP
  const errosConta = criarLimite(10, 15);    // senha errada, por conta (protege contra muitos IPs)
  const cadastrosPorIp = criarLimite(6, 60); // no máximo 6 contas novas por hora pelo mesmo endereço
  const ouvintes = new Set();                // avisados quando uma conta perde as sessões

  const acharConta = (usuario) => {
    const k = chaveUsuario(usuario);
    if (!k) return null;
    // se existirem contas antigas tipo "Zé" e "Ze" (a versão antiga deixava), o nome escrito igualzinho vence
    const exato = String(usuario).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
    const parecidas = banco.contas.filter((c) => c.chave === k);
    return parecidas.find((c) => c.usuario.normalize('NFC').toLowerCase() === exato) || parecidas[0] || null;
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

  // ---------- Rotas (o navegador chama antes de conectar) ----------
  const rotas = express.Router();
  rotas.use(express.json({ limit: '10kb' }));
  const responder = (res, status, corpo) => res.status(status).json(corpo);

  rotas.post('/cadastrar', async (req, res) => {
    if (banco.cadastroFechado) return responder(res, 403, { erro: 'O dono do servidor fechou o cadastro de contas novas. Peça para ele abrir.' });
    const ip = ipDe(req);
    if (cadastrosPorIp.bloqueado(ip)) return responder(res, 429, { erro: 'Muitas contas criadas daqui. Espere um pouco.' });
    const b = req.body || {};
    const u = validarUsuario(b.usuario);
    if (u.erro) return responder(res, 400, { erro: u.erro, campo: 'usuario' });
    const se = validarSenha(b.senha);
    if (se.erro) return responder(res, 400, { erro: se.erro, campo: 'senha' });
    if (acharConta(u.nome)) return responder(res, 409, { erro: 'Esse nome de usuário já tem dono. Escolha outro.', campo: 'usuario' });
    const sal = crypto.randomBytes(16).toString('hex');
    const conta = { id: crypto.randomUUID(), usuario: u.nome, chave: chaveUsuario(u.nome), sal, hash: await hashSenha(se.senha, sal), criada: Date.now(), ultimoLogin: 0 };
    // confere de novo (duas pessoas podem ter clicado ao mesmo tempo)
    if (acharConta(u.nome)) return responder(res, 409, { erro: 'Esse nome de usuário acabou de ser usado. Escolha outro.', campo: 'usuario' });
    banco.contas.push(conta);
    cadastrosPorIp.errou(ip);
    const token = novaSessao(conta, req.headers['user-agent']);
    console.log(`  Conta nova: ${conta.usuario}`);
    responder(res, 200, { ok: true, token, usuario: conta.usuario });
  });

  rotas.post('/entrar', async (req, res) => {
    const ip = ipDe(req);
    const b = req.body || {};
    const conta = acharConta(b.usuario);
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
      return responder(res, 401, { erro: 'Usuário ou senha incorretos.' });
    }
    errosLogin.limpar(ip);
    errosConta.limpar(conta.id);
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

  function dados(contaId) {
    const c = banco.contas.find((x) => x.id === contaId);
    return c ? { usuario: c.usuario, criada: c.criada } : null;
  }

  function sairDaSessao(hashSessao) {
    banco.sessoes = banco.sessoes.filter((s) => s.hash !== hashSessao);
    salvar();
  }

  // ---------- Comandos do dono do servidor (digitados na janela preta) ----------
  function listar() {
    return banco.contas.map((c) => ({ usuario: c.usuario, criada: c.criada, ultimoLogin: c.ultimoLogin }));
  }
  function apagar(usuario) {
    const conta = acharConta(usuario);
    if (!conta) return null;
    banco.contas = banco.contas.filter((c) => c !== conta);
    encerrarSessoes(conta.id);
    return conta.usuario;
  }
  async function definirSenha(usuario, nova) {
    const conta = acharConta(usuario);
    if (!conta) return { erro: 'Não achei essa conta.' };
    const se = validarSenha(nova);
    if (se.erro) return { erro: se.erro };
    conta.sal = crypto.randomBytes(16).toString('hex');
    conta.hash = await hashSenha(se.senha, conta.sal);
    errosConta.limpar(conta.id);
    encerrarSessoes(conta.id);
    return { ok: true, usuario: conta.usuario };
  }
  function cadastro(aberto) {
    if (typeof aberto === 'boolean') {
      banco.cadastroFechado = !aberto;
      salvar();
    }
    return !banco.cadastroFechado;
  }

  return {
    rotas, validarSessao, trocarSenha, dados, sairDaSessao, listar, apagar, definirSenha, cadastro,
    quandoEncerrar: (f) => ouvintes.add(f),
    total: () => banco.contas.length,
  };
};
