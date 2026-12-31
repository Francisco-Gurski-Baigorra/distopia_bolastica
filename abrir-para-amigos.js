'use strict';
// Cria o link para os seus amigos entrarem e SÓ mostra quando ele está mesmo abrindo.
//
//   node abrir-para-amigos.js        o link de sempre
//   node abrir-para-amigos.js nome   o link com nome (https://distopia-bolastica.loca.lt)
//
// São três caminhos, e o programa se vira sozinho entre eles:
//   1. srv.us      pronto em segundos e o endereço é sempre o mesmo (usa o SSH que já vem no Windows)
//   2. Cloudflare  responde mais rápido, mas às vezes leva vários minutos para o endereço entrar no ar
//   3. loca.lt     só se os outros dois falharem, porque antes de entrar mostra uma página em inglês
//
// Deixe a janela do servidor (1-iniciar) aberta junto com esta.

const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const tls = require('tls');
const pastaDosDados = require('./pasta-dos-dados');
const { abrirComNome } = require('./abrir-com-nome');
const { desenhar, anotar, apagar } = require('./link-dos-amigos');

const T = JSON.parse(process.env.LINK_TESTE || '{}'); // só para os testes: outros endereços e tempo acelerado
const SEG = T.segundo || 1000;
const PELO_PROGRAMA = !!process.env.DISTOPIA_PELO_PROGRAMA; // foi o programa do PC que abriu: não tem janela preta
const ULTIMO_CASO_DEPOIS = 20; // segundos sem nenhum link até abrir o loca.lt
const IPS_CLOUDFLARE = ['104.16.230.132', '104.16.231.132']; // por onde passam os links .trycloudflare.com
const DNS_PUBLICO = T.dns || ['https://dns.google/resolve', 'https://cloudflare-dns.com/dns-query'];

let porta = 3000;
try {
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'configuracao.json'), 'utf8'));
  if (cfg.porta) porta = Number(cfg.porta) || 3000;
} catch { /* usa a porta padrão */ }
if (process.env.PORT) porta = Number(process.env.PORT) || porta;

// Alguns antivírus "olham" as páginas seguras: aí o Node precisa confiar nos mesmos certificados que o Windows
try { tls.setDefaultCACertificates([...tls.getCACertificates('default'), ...tls.getCACertificates('system')]); } catch { /* Node mais antigo */ }

const espera = (seg) => new Promise((ok) => setTimeout(ok, seg * SEG));
const segundos = (desde) => (Date.now() - desde) / SEG;
const falar = (texto) => console.log('  ' + texto);

// ---------- Conferir se um link funciona ----------
// Com "ip", vai direto nele, sem perguntar o endereço para o Windows nem para o provedor.
function pedir(url, { ip, cabecalhos = {}, tempo = 8000 } = {}) {
  return new Promise((ok) => {
    const u = new URL(url);
    const opcoes = { headers: cabecalhos, agent: false };
    if (T.portaDeFora && u.protocol === 'https:') { opcoes.port = T.portaDeFora; ip = '127.0.0.1'; }
    if (ip) opcoes.lookup = (nome, o, cb) => (o.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4));
    const req = (u.protocol === 'http:' ? http : https).get(u, opcoes, (res) => {
      let corpo = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { corpo += c; if (corpo.length > 400000) req.destroy(); });
      res.on('end', () => ok({ codigo: res.statusCode, corpo }));
      res.on('error', () => ok(null));
    });
    const limite = setTimeout(() => req.destroy(), tempo); // vale para a resposta inteira
    req.on('error', () => ok(null));
    req.on('close', () => { clearTimeout(limite); ok(null); }); // se a resposta já veio, isto não muda nada
  });
}

// Como reconhecer ESTE servidor lá de fora: pela mesma resposta que ele dá aqui dentro
async function marcaDoServidor() {
  for (const caminho of ['/api/oi', '/']) {
    const r = await pedir(`http://127.0.0.1:${porta}${caminho}`, { tempo: 4000 });
    if (r && r.codigo === 200 && r.corpo) return { caminho, corpo: r.corpo };
  }
  return null;
}

// 'abre'  = quem clica cai direto no Distopia
// 'aviso' = funciona, mas antes o serviço do link mostra uma página dele para quem usa navegador
async function testarLink(url, ip) {
  const marca = await marcaDoServidor();
  if (!marca) return null;
  const chegou = async (cabecalhos) => {
    const r = await pedir(url + marca.caminho, { ip, cabecalhos });
    return !!r && r.codigo === 200 && r.corpo === marca.corpo;
  };
  if (ip) return await chegou({ 'user-agent': 'distopia-bolastica' }) ? 'abre' : null;
  if (await chegou({ 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) distopia-bolastica', accept: 'text/html,*/*' })) return 'abre';
  return await chegou({ 'user-agent': 'distopia-bolastica', 'bypass-tunnel-reminder': 'sim' }) ? 'aviso' : null;
}

// Tem serviço que abre, mas se arrasta tanto que a página nunca termina de carregar. Esse não serve.
async function ehRapido(url) {
  const r = await pedir(url + '/style.css', { cabecalhos: { 'user-agent': 'distopia-bolastica' }, tempo: T.tempoRapido || 8000 });
  return !!r && r.codigo === 200;
}

// Procura o endereço na lista da internet (DNS) usando servidores públicos.
// Devolve o número dele, null se ainda não existe, ou undefined se não deu para perguntar.
async function procurarNaLista(nome) {
  let achado;
  const respostas = await Promise.all(DNS_PUBLICO.map((base) => pedir(`${base}?name=${nome}&type=A`, { cabecalhos: { accept: 'application/dns-json' }, tempo: 6000 })));
  for (const r of respostas) {
    let dados;
    try { dados = JSON.parse(r.corpo); } catch { continue; }
    if (dados.Status !== 0 && dados.Status !== 3) continue; // problema do servidor de DNS, não do nome
    const linha = (dados.Answer || []).find((x) => x.type === 1);
    if (!linha) return null; // ainda não chegou em todos
    achado = linha.data;
  }
  return achado;
}

// ---------- Mostrar o link ----------
const links = { fixo: null, cloudflare: null, nome: null }; // os que estão funcionando agora, do melhor para o pior
const melhor = () => Object.keys(links).find((t) => links[t]);
let naTela = null; // o último que foi mostrado
let semLinkDesde = Date.now();

function mostrar(titulo, tipo) {
  const { url, avisos } = links[tipo];
  naTela = { tipo, titulo, url, avisos: [...avisos, 'Na primeira vez, cada um clica em "Criar conta" e escolhe usuário e senha.'] };
  console.log(desenhar(naTela));
  if (!PELO_PROGRAMA) falar('Deixe esta janela e a do 1-iniciar abertas. Para encerrar, feche as duas.\n');
  avisarServidor();
}
// a janela do 1-iniciar mostra o link também, e usa o .srv.us como ponte de voz (ponte.js)
const avisarServidor = () => anotar({ ...naTela, fixo: links.fixo ? links.fixo.url : null });
function subiu(tipo, url, avisos = []) {
  links[tipo] = { url, avisos };
  if (naTela && melhor()) avisarServidor();
  if (!naTela) return mostrar('PRONTO! Mande este link para os seus amigos:', tipo);
  if (links[naTela.tipo]?.url !== naTela.url) return mostrar('O link mudou. Mande este novo para os seus amigos:', tipo);
  if (naTela.tipo === 'nome') return mostrar('Um link melhor ficou pronto. De agora em diante, mande este:', tipo);
  // o que está na tela continua bom: não atrapalha
  if (tipo === 'cloudflare') falar(`Extra: se o Bola Kart ficar travando, este outro link responde mais rápido:\n      ${url}\n`);
  if (tipo === 'fixo') falar(`Extra: este outro link também funciona, e é sempre o mesmo:\n      ${url}\n`);
}
function caiu(tipo) {
  links[tipo] = null;
  if (naTela && melhor()) avisarServidor();
  if (naTela?.tipo !== tipo) return;
  if (melhor()) return mostrar('O link de antes caiu. Mande este para os seus amigos:', melhor());
  semLinkDesde = Date.now();
  apagar();
  falar('O link caiu. Criando outro...');
}

// Fica de olho em um link que já funciona. Volta quando ele para (falhou várias vezes seguidas ou o programa fechou).
let avisouServidor = false;
async function vigiar(url, prog, { ip, vezes = 4 } = {}) {
  for (let falhas = 0; falhas < vezes;) {
    for (let i = 0; i < (falhas ? 20 : 60); i++) {
      if (prog.fechou) return;
      await espera(1);
    }
    if (await testarLink(url, ip)) { falhas = 0; avisouServidor = false; continue; }
    if (!await marcaDoServidor()) {
      if (!avisouServidor) falar(PELO_PROGRAMA ? 'O servidor parou. O link volta a funcionar quando ele ligar.' : 'A janela do 1-iniciar foi fechada. Abra ela de novo que o mesmo link volta a funcionar.');
      avisouServidor = true;
    } else if (await procurarNaLista('www.cloudflare.com')) falhas++; // a internet está boa: o problema é o link
  }
}

// ---------- Abrir outros programas ----------
const filhos = new Set();
function abrirPrograma(programa, args, aoFalar = () => {}) {
  let p;
  const prog = {
    fechou: null, // vira o motivo quando o programa fecha
    fechar() { if (!prog.fechou) { prog.fechou = 'fechado por mim'; p.kill(); } },
  };
  try {
    p = spawn(programa, args, { stdio: 'pipe', windowsHide: true });
  } catch (e) { prog.fechou = e.message; return prog; }
  const fim = (motivo) => { filhos.delete(p); prog.fechou = prog.fechou || motivo; };
  filhos.add(p);
  p.on('error', (e) => fim(e.code === 'ENOENT' ? 'nao-instalado' : e.message));
  p.on('exit', (codigo) => fim('fechou sozinho (código ' + codigo + ')'));
  p.stdin.on('error', () => {}); // a entrada fica aberta: alguns programas encerram quando ela fecha
  for (const saida of [p.stdout, p.stderr]) {
    let resto = '';
    saida.setEncoding('utf8');
    saida.on('data', (c) => {
      const linhas = (resto + c).split(/\r?\n/);
      resto = linhas.pop();
      linhas.forEach(aoFalar);
    });
  }
  return prog;
}
function programaDoSsh(nome) { // ssh ou ssh-keygen
  const doWindows = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'OpenSSH', nome + '.exe');
  return T[nome] || (fs.existsSync(doWindows) ? doWindows : nome);
}

// ---------- 1º caminho: o link fixo (srv.us) ----------
// O endereço sai desta chave, criada uma vez só. Enquanto ela existir, o link é o mesmo.
async function chaveDoLink() {
  const chave = path.join(pastaDosDados(), 'chave-do-link');
  if (!fs.existsSync(chave)) {
    try { fs.mkdirSync(path.dirname(chave), { recursive: true }); } catch { /* o ssh-keygen vai reclamar */ }
    const prog = abrirPrograma(programaDoSsh('ssh-keygen'), ['-q', '-t', 'ed25519', '-N', '', '-C', 'distopia-bolastica', '-f', chave]);
    for (let i = 0; i < 40 && !prog.fechou; i++) await espera(0.5);
    prog.fechar();
  }
  return fs.existsSync(chave) ? chave : null;
}
async function caminhoFixo() {
  const chave = await chaveDoLink();
  if (!chave) return;
  let foraDesde = null; // quando a conexão caiu. O endereço é o mesmo: só avisa se demorar para voltar
  const conferirQueda = () => { if (foraDesde && segundos(foraDesde) > 25) { foraDesde = null; caiu('fixo'); } };
  for (let pausa = 1; ; pausa = Math.min(pausa * 2, 30)) {
    let url = null, funcionou = false;
    const prog = abrirPrograma(programaDoSsh('ssh'), ['-T', '-F', 'none', '-i', chave, '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes',
      '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=12', '-o', 'ServerAliveInterval=15', '-o', 'ExitOnForwardFailure=yes',
      '-R', `1:127.0.0.1:${porta}`, 'nomatch@srv.us'], (l) => {
      const m = l.match(/https:\/\/[a-z0-9-]+\.srv\.us/i);
      if (m) url = m[0].toLowerCase();
    });
    for (const inicio = Date.now(); !funcionou && !prog.fechou && segundos(inicio) < 30;) {
      funcionou = !!url && await testarLink(url) === 'abre' && await ehRapido(url);
      if (funcionou) break;
      conferirQueda();
      await espera(1);
    }
    if (funcionou) {
      foraDesde = null;
      if (links.fixo?.url !== url) subiu('fixo', url, ['Este link não muda: da próxima vez vai ser o mesmo.']);
      pausa = 1;
      await vigiar(url, prog, { vezes: 2 });
      foraDesde = Date.now();
    }
    prog.fechar();
    if (prog.fechou === 'nao-instalado') return;
    await espera(pausa);
    conferirQueda();
  }
}

// ---------- 2º caminho: Cloudflare ----------
async function caminhoCloudflare() {
  for (let pausa = 5; ; pausa = Math.min(pausa * 2, 120)) {
    let url = null;
    const prog = abrirPrograma(T.cloudflared || 'cloudflared', ['tunnel', '--url', `http://localhost:${porta}`], (l) => {
      // o endereço sempre tem várias palavras com hífen (assim não confunde com api.trycloudflare.com)
      const m = l.match(/https:\/\/[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com/i);
      if (m) url = url || m[0].toLowerCase();
    });
    for (let i = 0; i < 60 && !url && !prog.fechou; i++) await espera(1);

    const estado = url && await esperarEntrarNoAr(url, prog);
    if (estado) {
      subiu('cloudflare', url, estado === 'abre' ? [] : ['(Não consegui conferir daqui. Se não abrir, espere um minuto e tente de novo.)']);
      pausa = 5;
      if (estado === 'abre') await vigiar(url, prog, { ip: IPS_CLOUDFLARE[0] });
      else while (!prog.fechou) await espera(5);
      caiu('cloudflare');
    }
    prog.fechar();
    if (prog.fechou === 'nao-instalado') return;
    await espera(pausa);
  }
}

// 'abre'         = funcionando, pode mandar
// 'sem conferir' = já está na lista da internet, mas não consegui abrir deste computador
// null           = não entrou no ar
async function esperarEntrarNoAr(url, prog) {
  const inicio = Date.now();
  let certos = 0, abreDesde = null, naListaDesde = null, verLista = 60;
  for (let i = 0; !prog.fechou && segundos(inicio) < 25 * 60; i++) {
    // Pergunta direto para a Cloudflare. Se o Windows ou o provedor perguntar por um endereço que ainda
    // não existe, eles decoram essa resposta e o link não abre nem depois de pronto.
    certos = await testarLink(url, IPS_CLOUDFLARE[i % 2]) ? certos + 1 : 0; // no começo ele falha às vezes: quero 3 seguidas
    const agora = segundos(inicio);
    if (certos >= 3 || agora >= verLista) {
      verLista = agora + 60;
      const achado = await procurarNaLista(new URL(url).hostname);
      if (certos >= 3) {
        abreDesde ??= agora;
        if (achado !== null || agora - abreDesde > 120) return 'abre';
      } else if (achado) {
        naListaDesde ??= agora;
        if (agora - naListaDesde >= 120) return 'sem conferir';
      }
    }
    await espera(certos >= 3 ? 10 : certos ? 2 : 4);
  }
  return null;
}

// ---------- 3º caminho: loca.lt ----------
// Volta quando o link cair, ou se ele não funcionar dentro do limite.
async function caminhoComNome({ limite = 60, dizer } = {}) {
  let url = null, numero = '', mostrado = false;
  const tunel = abrirComNome({ porta, falar: dizer, aoAbrir: (u, n) => { url = u; numero = n; } });
  for (const inicio = Date.now(); !mostrado && segundos(inicio) < limite;) {
    const estado = url && await testarLink(url);
    if (links.fixo || links.cloudflare) break; // um melhor ficou pronto antes: não precisa
    if (!estado) { await espera(2); continue; }
    mostrado = true;
    subiu('nome', url, estado === 'abre' ? [] : [
      'Antes de entrar, abre uma página em inglês com um número no topo. É só',
      `copiar esse número${numero ? ` (${numero})` : ''} no campo e clicar em "Continue".`,
    ]);
    await vigiar(url, {});
    caiu('nome');
  }
  tunel.fechar();
}
async function cuidarDoUltimoCaso() {
  for (;;) {
    await espera(1);
    if (melhor() || segundos(semLinkDesde) < ULTIMO_CASO_DEPOIS) continue;
    await caminhoComNome();
    await espera(5);
  }
}

// ---------- Fechar tudo junto ----------
process.on('exit', () => {
  for (const p of filhos) p.kill();
  apagar();
});
for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  try { process.on(sinal, () => process.exit(0)); } catch { /* nem todo sistema tem todos */ }
}

// ---------- Começo ----------
(async () => {
  console.log('');
  if (!await marcaDoServidor()) {
    falar(PELO_PROGRAMA ? 'Esperando o servidor ligar...' : 'O servidor ainda não está aberto. Abra o 1-iniciar e deixe a janela dele aberta. Estou esperando...');
    while (!await marcaDoServidor()) await espera(2);
  }
  semLinkDesde = Date.now();
  setInterval(() => (melhor() ? avisarServidor() : null), 60 * SEG);
  if (process.argv[2] === 'nome') {
    falar('Abrindo o link com nome. Ele aparece aqui assim que estiver funcionando...');
    for (;;) {
      await caminhoComNome({ limite: Infinity, dizer: falar });
      await espera(5);
    }
  }
  falar('Criando o link para os seus amigos. Ele aparece aqui assim que estiver funcionando...');
  setInterval(() => (melhor() ? null : falar(`Ainda criando o link... (${Math.round(segundos(semLinkDesde))} segundos)`)), 15 * SEG);
  caminhoFixo();
  caminhoCloudflare();
  cuidarDoUltimoCaso();
})();
