'use strict';
// Abre o Distopia Bolastica na internet com um link que tem o nome do servidor:
//   https://distopia-bolastica.loca.lt
// Usa o serviço gratuito localtunnel (loca.lt). Não precisa instalar nada além do Node.
// Deixe a janela do servidor (1-iniciar) aberta junto com esta.

const https = require('https');
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');

const SERVIDOR = process.env.LT_SERVIDOR || 'https://localtunnel.me';
const cliente = SERVIDOR.startsWith('http:') ? http : https;
const NOMES = ['distopia-bolastica', 'distopiabolastica', 'distopia-bolastica-oficial', 'a-distopia-bolastica'];

let porta = 3000;
try {
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'configuracao.json'), 'utf8'));
  if (cfg.porta) porta = Number(cfg.porta) || 3000;
} catch { /* usa a porta padrão */ }

function pedirJson(url) {
  return new Promise((ok, falha) => {
    const req = cliente.get(url, { timeout: 15000 }, (res) => {
      let corpo = '';
      res.on('data', (c) => (corpo += c));
      res.on('end', () => {
        try {
          const dados = JSON.parse(corpo);
          if (res.statusCode !== 200) return falha(new Error(dados.message || 'o serviço respondeu com erro ' + res.statusCode));
          ok(dados);
        } catch {
          falha(new Error('resposta estranha do serviço (código ' + res.statusCode + ')'));
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('o serviço demorou demais para responder')));
    req.on('error', falha);
  });
}

function pedirTexto(url) {
  return new Promise((ok) => {
    https.get(url, { timeout: 10000 }, (res) => {
      let corpo = '';
      res.on('data', (c) => (corpo += c));
      res.on('end', () => ok(corpo.trim()));
    }).on('error', () => ok(''));
  });
}

// Cada conexão do túnel: liga o servidor do localtunnel com o servidor daqui
function abrirConexao(info, aoMorrer) {
  const remoto = net.connect({ host: info.ip || new URL(SERVIDOR).hostname, port: info.port });
  remoto.setKeepAlive(true);
  let morreu = false;
  const morrer = () => {
    if (morreu) return;
    morreu = true;
    aoMorrer();
  };
  remoto.on('error', () => remoto.destroy());
  remoto.on('close', morrer);
  const ligarLocal = () => {
    if (remoto.destroyed) return morrer();
    remoto.pause();
    const local = net.connect({ host: 'localhost', port: porta });
    local.once('error', (err) => {
      local.destroy();
      if (err.code === 'ECONNREFUSED' || err.code === 'ECONNRESET') {
        if (!avisouServidorFechado) {
          avisouServidorFechado = true;
          console.log('\n  O servidor (janela 1-iniciar) não está aberto. Abra ele que eu conecto sozinho.\n');
        }
        return setTimeout(ligarLocal, 1500);
      }
      remoto.destroy();
    });
    local.once('connect', () => {
      avisouServidorFechado = false;
      remoto.resume();
      remoto.pipe(local).pipe(remoto);
    });
    remoto.once('close', () => local.destroy());
  };
  remoto.once('connect', ligarLocal);
}
let avisouServidorFechado = false;

async function abrir(tentativa = 0) {
  // o primeiro nome pode estar "preso" na nossa própria conexão que acabou de cair: insiste um pouco nele
  const lista = tentativa < 3 ? NOMES.slice(0, 1) : NOMES;
  for (const nome of lista) {
    let info;
    try {
      info = await pedirJson(`${SERVIDOR}/${nome}`);
    } catch (err) {
      console.log(`  Não consegui falar com o loca.lt (${err.message}).`);
      break;
    }
    if (info.id !== nome) {
      if (tentativa < 3) {
        console.log('  O nome ainda está ocupado (talvez pela conexão anterior). Tentando de novo em 5 segundos...');
        return setTimeout(() => abrir(tentativa + 1), 5000);
      }
      continue; // esse nome está sendo usado por outra pessoa: tenta o próximo
    }
    const senha = process.env.LT_SERVIDOR ? '127.0.0.1' : await pedirTexto('https://loca.lt/mytunnelpassword');
    console.log('\n  =============================================================');
    console.log('   PRONTO! Mande este link para os seus amigos:');
    console.log(`\n      ${info.url}\n`);
    console.log('   Na primeira vez, o site loca.lt mostra uma página pedindo');
    console.log('   uma "Tunnel Password". É só eles digitarem:');
    console.log(`\n      ${senha || '(abra https://loca.lt/mytunnelpassword neste computador para ver)'}\n`);
    console.log('   Depois disso, cada um entra com o usuário e a senha dele');
    console.log('   (na primeira vez, clica em "Criar conta").');
    console.log('  =============================================================\n');
    console.log('  Deixe esta janela aberta. Para encerrar, feche ela.');
    const vagas = info.max_conn_count || 10;
    let ativas = 0;
    let caiu = false;
    const manter = () => {
      ativas++;
      abrirConexao(info, () => {
        ativas--;
        if (caiu) return;
        // reabre a conexão que caiu; se todas caírem de uma vez, recomeça do zero
        setTimeout(() => {
          if (ativas === 0 && !caiu) {
            caiu = true;
            console.log('  A conexão com o loca.lt caiu. Reconectando...');
            return setTimeout(() => abrir(0), 2000);
          }
          if (!caiu) manter();
        }, 300);
      });
    };
    for (let i = 0; i < vagas; i++) manter();
    return;
  }
  console.log('  Tentando de novo em 10 segundos... (se continuar falhando, use o 2-abrir-para-amigos)');
  setTimeout(() => abrir(tentativa + 1), 10000);
}

console.log('\n  Abrindo o link com nome para o Distopia Bolastica (porta ' + porta + ')...');
abrir();
