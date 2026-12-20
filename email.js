'use strict';
// ENVIO DE E-MAIL (para o código de "esqueci a senha").
// Usa a conta de e-mail que o dono do servidor colocar no configuracao.json
// (o jeito mais fácil é um Gmail com "senha de app"; veja o LEIA-ME).

module.exports = function iniciarEmail(cfgEmail, nomeServidor) {
  const c = cfgEmail || {};
  const usuario = String(c.usuario || '').trim();
  const senha = String(c.senha || '').replace(/\s+/g, ''); // a senha de app do Google vem com espaços
  let transporte = null;
  let problema = null;

  if (usuario && senha) {
    try {
      const nodemailer = require('nodemailer');
      const porta = Number(c.porta) || 465;
      transporte = nodemailer.createTransport({
        host: String(c.servidor || 'smtp.gmail.com').trim(),
        port: porta,
        secure: porta === 465,
        auth: { user: usuario, pass: senha },
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 20000,
      });
    } catch (e) {
      problema = 'não consegui carregar o envio de e-mail (' + e.message + '). Abra o 1-iniciar de novo para instalar o que falta.';
    }
  }

  return {
    configurado: () => !!transporte,
    problema: () => problema,
    async testar() {
      if (!transporte) return false;
      await transporte.verify();
      return true;
    },
    enviar(para, assunto, texto, html) {
      if (!transporte) return Promise.reject(new Error('e-mail não configurado'));
      const de = String(c.remetente || '').trim() || `"${nomeServidor()}" <${usuario}>`;
      return transporte.sendMail({ from: de, to: para, subject: assunto, text: texto, html });
    },
  };
};
