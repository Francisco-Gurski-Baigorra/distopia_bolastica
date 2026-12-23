'use strict';
// Link com o nome do servidor:  https://distopia-bolastica.loca.lt
// Usa o serviço gratuito localtunnel (loca.lt). Não precisa instalar nada além do Node.
// Quem usa este arquivo é o abrir-para-amigos.js (janelas 2-abrir-para-amigos e 2b-link-com-nome).

const https = require('https');
const http = require('http');
const net = require('net');

const SERVIDOR = process.env.LT_SERVIDOR || 'https://localtunnel.me';
const cliente = SERVIDOR.startsWith('http:') ? http : https;
const NOMES = ['distopia-bolastica', 'distopiabolastica', 'distopia-bolastica-oficial', 'a-distopia-bolastica'];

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

// O número que a página do loca.lt pede na primeira vez (é o endereço de internet deste computador)
function pedirNumero() {
  if (process.env.LT_SERVIDOR) return Promise.resolve('203.0.113.7');
  return new Promise((ok) => {
    const req = https.get('https://loca.lt/mytunnelpassword', { timeout: 10000 }, (res) => {
      let corpo = '';
      res.on('data', (c) => (corpo += c));
      res.on('end', () => ok(/^[0-9a-f.:]{7,45}$/i.test(corpo.trim()) ? corpo.trim() : ''));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => ok(''));
  });
}

// Abre o túnel e reabre sozinho quando cai. "aoAbrir" recebe o link e o número da página do loca.lt.
function abrirComNome({ porta, aoAbrir, falar = () => {} }) {
  let fechado = false;
  let avisouServidorFechado = false;
  const abertas = new Set();

  // Cada conexão do túnel: liga o servidor do localtunnel com o servidor daqui
  function abrirConexao(info, aoMorrer) {
    const remoto = net.connect({ host: info.ip || new URL(SERVIDOR).hostname, port: info.port });
    abertas.add(remoto);
    remoto.setKeepAlive(true);
    let morreu = false;
    const morrer = () => {
      if (morreu) return;
      morreu = true;
      abertas.delete(remoto);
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
            falar('O servidor (janela 1-iniciar) não está aberto. Abra ele que eu conecto sozinho.');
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

  async function abrir(tentativa = 0) {
    if (fechado) return;
    // o primeiro nome pode estar "preso" na nossa própria conexão que acabou de cair: insiste um pouco nele
    const lista = tentativa < 3 ? NOMES.slice(0, 1) : NOMES;
    for (const nome of lista) {
      let info;
      try {
        info = await pedirJson(`${SERVIDOR}/${nome}`);
      } catch (err) {
        falar(`Não consegui falar com o loca.lt (${err.message}).`);
        break;
      }
      if (fechado) return;
      if (info.id !== nome) {
        if (tentativa < 3) {
          falar('O nome ainda está ocupado (talvez pela conexão anterior). Tentando de novo em 5 segundos...');
          return setTimeout(() => abrir(tentativa + 1), 5000);
        }
        continue; // esse nome está sendo usado por outra pessoa: tenta o próximo
      }
      const vagas = info.max_conn_count || 10;
      let ativas = 0;
      let caiu = false;
      const manter = () => {
        ativas++;
        abrirConexao(info, () => {
          ativas--;
          if (caiu || fechado) return;
          // reabre a conexão que caiu; se todas caírem de uma vez, recomeça do zero
          setTimeout(() => {
            if (caiu || fechado) return;
            if (ativas === 0) {
              caiu = true;
              falar('A conexão com o loca.lt caiu. Reconectando...');
              return setTimeout(() => abrir(0), 2000);
            }
            manter();
          }, 300);
        });
      };
      for (let i = 0; i < vagas; i++) manter();
      const numero = await pedirNumero();
      if (!fechado) aoAbrir(info.url, numero);
      return;
    }
    falar('Tentando de novo em 10 segundos...');
    setTimeout(() => abrir(tentativa + 1), 10000);
  }

  abrir();
  return {
    fechar() {
      fechado = true;
      for (const s of abertas) s.destroy();
    },
  };
}

module.exports = { abrirComNome };
