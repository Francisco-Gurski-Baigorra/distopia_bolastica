'use strict';
// A parte do dono: liga o servidor e o link dos amigos (o que antes eram as duas janelas pretas), cuida dos dois
// e conversa com o servidor para o painel.
const { app, utilityProcess, powerSaveBlocker } = require('electron');
const { EventEmitter } = require('events');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const ajustes = require('./ajustes');

const RESERVA = path.join(app.getPath('userData'), 'servidor-reserva');
const LINK_ANOTADO = path.join(os.tmpdir(), 'distopia-bolastica-link.json'); // onde a janela preta do link anota o endereço
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

const ehPastaDoServidor = (pasta) => {
  try { return JSON.parse(fs.readFileSync(path.join(pasta, 'package.json'), 'utf8')).name === 'distopia-bolastica' && fs.existsSync(path.join(pasta, 'server.js')); } catch { return false; }
};
const versaoDaPasta = (pasta) => { try { return JSON.parse(fs.readFileSync(path.join(pasta, 'package.json'), 'utf8')).version; } catch { return null; } };

class Dono extends EventEmitter {
  constructor(pasta) {
    super();
    this.pasta = pasta;         // a pasta que o dono usa (onde ele descompacta o zip)
    this.usando = null;         // de onde o servidor está rodando agora (ela, ou a cópia de reserva)
    this.porta = 3000;
    this.estado = 'desligado';  // desligado, ligando, ligado, por-fora (pela janela preta) ou erro
    this.erro = '';
    this.link = null;           // { url, titulo, avisos, fixo }
    this.registro = [];         // o que as janelas pretas mostrariam
    this.pedidos = new Map();
    this.quedas = [];
    this.servidor = this.tunel = null;
    this.querLigado = false;
  }

  mudar(dados) { Object.assign(this, dados); this.emit('mudou'); }
  anotar(texto) {
    for (const l of String(texto).split(/\r?\n/)) if (l.trim()) this.registro.push(l.replace(/^ {2}/, ''));
    if (this.registro.length > 500) this.registro.splice(0, this.registro.length - 500);
    this.emit('registro');
  }
  get endereco() { return `http://localhost:${this.porta}`; }

  // ---------- Ligar ----------
  async ligar() {
    this.querLigado = true;
    const daPasta = ehPastaDoServidor(this.pasta);
    this.usando = daPasta ? this.pasta : ehPastaDoServidor(RESERVA) ? RESERVA : null;
    if (!this.usando) return this.mudar({ estado: 'erro', erro: 'sem-pasta' });
    this.porta = this.lerPorta();
    this.mudar({ estado: 'ligando', erro: '' });
    if (await this.responde()) return this.jaEstavaLigado();
    if (!this.querLigado) return;
    const p = this.servidor = this.abrir('server.js', 'servidor');
    p.on('message', (m) => this.recado(m));
    p.once('exit', (codigo) => {
      if (this.servidor !== p) return;
      this.servidor = null;
      for (const ok of this.pedidos.values()) ok(null);
      this.pedidos.clear();
      if (this.querLigado) this.caiu(codigo);
    });
    for (let i = 0; i < 120 && this.servidor === p; i++) {
      if (await this.responde()) return this.subiu();
      await espera(150);
    }
    if (this.servidor === p) this.mudar({ estado: 'erro', erro: 'demorou' });
  }
  subiu() {
    if (!this.acordado) this.acordado = powerSaveBlocker.start('prevent-app-suspension'); // o PC não dorme com o servidor ligado
    this.mudar({ estado: 'ligado' });
    this.abrirLink();
    this.vigiarPasta();
    if (this.usando === this.pasta) this.guardarReserva();
  }
  // Já tem um servidor aberto neste PC (pela janela preta do 1-iniciar): usa ele, e assume quando ele fechar
  async jaEstavaLigado() {
    this.mudar({ estado: 'por-fora' });
    this.abrirLink();
    while (this.querLigado && this.estado === 'por-fora') {
      await espera(3000);
      if (!await this.responde() && !await this.responde()) {
        if (this.querLigado && this.estado === 'por-fora') { this.anotar('A janela preta do servidor foi fechada. Ligando por aqui.'); this.ligar(); }
        return;
      }
    }
  }
  caiu(codigo) {
    this.fecharLink();
    const agora = Date.now();
    this.quedas = [...this.quedas.filter((t) => agora - t < 60000), agora];
    this.anotar(`O servidor parou (código ${codigo}).`);
    if (codigo === 3) return this.mudar({ estado: 'erro', erro: 'porta' });
    if (this.quedas.length > 4) return this.mudar({ estado: 'erro', erro: 'caindo' });
    this.mudar({ estado: 'ligando' });
    setTimeout(() => { if (this.querLigado && !this.servidor) this.ligar(); }, 1200);
  }
  async desligar() {
    this.querLigado = false;
    clearInterval(this.olheiro);
    if (this.acordado !== undefined) { powerSaveBlocker.stop(this.acordado); this.acordado = undefined; }
    const [s, t] = [this.servidor, this.tunel];
    this.servidor = this.tunel = null;
    await Promise.all([this.fechar(t), this.fechar(s)]);
    this.mudar({ estado: 'desligado', link: null });
  }
  async reiniciar() { await this.desligar(); await this.ligar(); }

  lerPorta() {
    if (process.env.PORT) return Number(process.env.PORT) || 3000;
    for (const arq of [path.join(this.usando, 'configuracao.json'), path.join(this.usando, 'configuracao.exemplo.json')]) {
      try { return Number(JSON.parse(fs.readFileSync(arq, 'utf8')).porta) || 3000; } catch { /* tenta o próximo */ }
    }
    return 3000;
  }
  // O servidor que está nesta porta é o Distopia?
  responde() {
    return new Promise((ok) => {
      const req = http.get({ host: '127.0.0.1', port: this.porta, path: '/api/oi', timeout: 2500, agent: false }, (r) => {
        let t = '';
        r.on('data', (c) => { t += c; });
        r.on('end', () => ok(t.startsWith('distopia-bolastica')));
      });
      req.on('error', () => ok(false));
      req.on('timeout', () => { req.destroy(); ok(false); });
    });
  }
  abrir(arquivo, nome) {
    const p = utilityProcess.fork(path.join(__dirname, 'rodar.js'), [this.usando, arquivo], {
      cwd: this.usando, stdio: 'pipe', serviceName: 'Distopia Bolastica: ' + nome, env: { ...process.env, PATH: caminhos(), DISTOPIA_PELO_PROGRAMA: '1' },
    });
    for (const s of [p.stdout, p.stderr]) { s.setEncoding('utf8'); s.on('data', (t) => this.anotar(t)); }
    return p;
  }
  // Pede para sair (ele grava o que faltava). Se não sair logo, fecha.
  fechar(p) {
    if (!p) return null;
    return new Promise((ok) => {
      const limite = setTimeout(() => p.kill(), 2500);
      p.once('exit', () => { clearTimeout(limite); ok(); });
      try { p.postMessage({ cmd: 'sair' }); } catch { p.kill(); }
    });
  }

  // ---------- O link dos amigos ----------
  abrirLink() {
    if (this.tunel) return;
    // a janela preta do link também está aberta: usa o dela
    const anotado = this.linkAnotado();
    if (anotado) {
      this.mudar({ link: anotado });
      const ver = setInterval(() => {
        if (this.tunel || !this.querLigado) return clearInterval(ver);
        const l = this.linkAnotado();
        if (l) return l.url !== this.link?.url && this.mudar({ link: l });
        clearInterval(ver);
        this.mudar({ link: null });
        this.abrirLink();
      }, 5000);
      return;
    }
    const p = this.tunel = this.abrir('abrir-para-amigos.js', 'link');
    p.on('message', (m) => { if (this.tunel === p && m && 'link' in m) this.mudar({ link: m.link }); });
    p.once('exit', () => {
      if (this.tunel !== p) return;
      this.tunel = null;
      this.mudar({ link: null });
      setTimeout(() => { if (this.querLigado && ['ligado', 'por-fora'].includes(this.estado)) this.abrirLink(); }, 5000);
    });
  }
  linkAnotado() {
    try {
      const l = JSON.parse(fs.readFileSync(LINK_ANOTADO, 'utf8'));
      if (Date.now() - l.quando > 150000) return null;
      process.kill(l.pid, 0); // (o 0 só pergunta se a janela ainda está aberta)
      return l;
    } catch { return null; }
  }
  fecharLink() { const t = this.tunel; this.tunel = null; this.link = null; return this.fechar(t); }

  // ---------- Conversa com o servidor (contas, cadastro...) ----------
  recado(m) {
    if (!m) return;
    if (m.resposta && this.pedidos.has(m.resposta)) { this.pedidos.get(m.resposta)(m.dados); this.pedidos.delete(m.resposta); }
    if (m.aviso === 'mudou') this.emit('mudou');
  }
  pedir(cmd, dados) {
    if (!this.servidor) return Promise.resolve(null);
    const id = Math.random().toString(36).slice(2);
    return new Promise((ok) => {
      this.pedidos.set(id, ok);
      setTimeout(() => { if (this.pedidos.delete(id)) ok(null); }, 6000);
      this.servidor.postMessage({ cmd, id, dados });
    });
  }

  // ---------- Versão nova e cópia de reserva ----------
  // O dono descompactou um zip novo por cima da pasta: avisa para reiniciar
  vigiarPasta() {
    clearInterval(this.olheiro);
    const era = versaoDaPasta(this.pasta);
    let avisada = null;
    this.olheiro = setInterval(() => {
      const agora = versaoDaPasta(this.pasta);
      if (!agora || agora === era || agora === avisada || !ehPastaDoServidor(this.pasta)) return;
      avisada = agora;
      setTimeout(() => this.emit('versao-nova', agora), 4000); // (deixa terminar de copiar os arquivos)
    }, 5000);
  }
  // Se um dia a pasta for apagada ou mudar de lugar, o servidor continua funcionando com esta cópia
  guardarReserva() {
    const marca = path.join(RESERVA, '.de');
    const assinatura = () => ['package.json', 'server.js', 'configuracao.json', 'jogos', 'public', 'public/app.js', 'public/sons', 'public/figurinhas-fixas'].map((f) => { try { return Math.round(fs.statSync(path.join(this.pasta, f)).mtimeMs); } catch { return 0; } }).join();
    try { if (fs.readFileSync(marca, 'utf8') === assinatura()) return; } catch { /* ainda não tem */ }
    // só o que é do servidor (se ele foi descompactado direto em Downloads, o resto dos arquivos de lá não entra)
    const doServidor = (f) => !f || /\.(js|json)$/i.test(f) || f === 'public' || f === 'jogos';
    const nova = RESERVA + '-nova';
    fs.promises.rm(nova, { recursive: true, force: true })
      .then(() => fs.promises.cp(this.pasta, nova, { recursive: true, filter: (de) => doServidor(path.relative(this.pasta, de).split(path.sep)[0]) }))
      .then(() => fs.promises.writeFile(path.join(nova, '.de'), assinatura()))
      .then(() => fs.promises.rm(RESERVA, { recursive: true, force: true }))
      .then(() => fs.promises.rename(nova, RESERVA))
      .catch((e) => console.error('Cópia de reserva:', e.message));
  }
}

// Onde o Windows costuma guardar o cloudflared (o link reserva), igual ao 2-abrir-para-amigos.bat
function caminhos() {
  if (process.platform !== 'win32') return process.env.PATH;
  const e = process.env, L = e.LOCALAPPDATA || '', P = e.ProgramFiles || '', P86 = e['ProgramFiles(x86)'] || '';
  return [e.PATH || e.Path, `${L}\\Microsoft\\WindowsApps`, `${L}\\Microsoft\\WinGet\\Links`, `${P}\\cloudflared`, `${P86}\\cloudflared`].filter(Boolean).join(';');
}

module.exports = { Dono, ehPastaDoServidor, versaoDaPasta };
