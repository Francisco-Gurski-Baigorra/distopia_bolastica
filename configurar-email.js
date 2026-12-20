'use strict';
// Ajuda a configurar o e-mail que manda o código do "esqueci a senha".
// Pergunta o Gmail e a senha de app, grava no configuracao.json e manda um e-mail de teste.

const fs = require('fs');
const path = require('path');
const readline = require('readline');

const ARQ = path.join(__dirname, 'configuracao.json');
const EXEMPLO = path.join(__dirname, 'configuracao.exemplo.json');

const rl = readline.createInterface({ input: process.stdin, terminal: false });
const linhas = rl[Symbol.asyncIterator]();
async function perguntar(t) {
  process.stdout.write(t);
  const { value } = await linhas.next();
  return String(value || '').trim();
}

(async () => {
  console.log('');
  console.log('  CONFIGURAR O E-MAIL DO "ESQUECI A SENHA"');
  console.log('  ========================================');
  console.log('  Os códigos para trocar a senha saem de um Gmail seu (pode ser um Gmail novo,');
  console.log('  só para isso). Antes de continuar, crie a "senha de app" desse Gmail:');
  console.log('    1. Ative a verificação em duas etapas: https://myaccount.google.com/security');
  console.log('    2. Abra https://myaccount.google.com/apppasswords');
  console.log('    3. Digite um nome (ex.: Distopia) e clique em Criar');
  console.log('    4. Copie o código de 16 letras que aparecer');
  console.log('');
  if (!fs.existsSync(ARQ)) {
    if (!fs.existsSync(EXEMPLO)) {
      console.log('  Não achei o configuracao.json. Abra o 1-iniciar uma vez e depois rode este de novo.');
      return fim();
    }
    fs.copyFileSync(EXEMPLO, ARQ);
  }
  let cfg;
  try {
    cfg = JSON.parse(fs.readFileSync(ARQ, 'utf8'));
  } catch (e) {
    console.log('  O configuracao.json está com algum erro de digitação (' + e.message + ').');
    console.log('  Arrume ou apague ele (o servidor cria outro) e rode este de novo.');
    return fim();
  }
  const usuario = (await perguntar('  Qual Gmail vai mandar os códigos? ')).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(usuario)) {
    console.log('  Esse e-mail não parece certo. Rode de novo.');
    return fim();
  }
  let servidor = 'smtp.gmail.com';
  let porta = 465;
  if (!/@(gmail|googlemail)\.com$/.test(usuario)) {
    console.log('  Esse e-mail não é Gmail. Vou precisar do servidor SMTP do seu provedor.');
    servidor = (await perguntar('  Servidor SMTP (ex.: smtp.seuprovedor.com): ')) || servidor;
    porta = Number(await perguntar('  Porta (normalmente 465 ou 587): ')) || 465;
  }
  const senha = (await perguntar('  Cole aqui a senha de app (16 letras): ')).replace(/\s+/g, '');
  if (senha.length < 8) {
    console.log('  Essa senha parece curta demais. Rode de novo.');
    return fim();
  }
  cfg.email = { servidor, porta, usuario, senha, remetente: `"${cfg.nomeDoServidor || 'Distopia Bolastica'}" <${usuario}>` };
  fs.writeFileSync(ARQ, JSON.stringify(cfg, null, 2));
  console.log('');
  console.log('  Gravei no configuracao.json. Mandando um e-mail de teste para ' + usuario + '...');
  try {
    const email = require('./email')(cfg.email, () => cfg.nomeDoServidor || 'Distopia Bolastica');
    await email.testar();
    await email.enviar(usuario, 'Teste do ' + (cfg.nomeDoServidor || 'Distopia Bolastica'),
      'Se você recebeu este e-mail, o "esqueci a senha" está funcionando!',
      '<p style="font-family:Arial,sans-serif">Se você recebeu este e-mail, o <b>"esqueci a senha"</b> está funcionando!</p>');
    console.log('  DEU CERTO! Confira a caixa de entrada (ou o spam).');
    console.log('  Feche e abra o 1-iniciar para o servidor usar o e-mail novo.');
  } catch (e) {
    console.log('  NÃO deu certo: ' + e.message);
    console.log('  Confira se copiou a senha de app inteira e se a verificação em duas etapas está ligada.');
    console.log('  (A senha normal do Gmail não funciona, precisa ser a senha de app.)');
  }
  fim();
})();

function fim() {
  rl.close();
}
