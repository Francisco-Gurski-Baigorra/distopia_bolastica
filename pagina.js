'use strict';
// Entrega a página do jeito mais leve: junta os scripts num arquivo só e os estilos em outro, comprime tudo e
// manda o navegador guardar. Pelo link dos amigos cada pedido dá uma volta grande pela internet, então menos
// pedidos e menos bytes fazem muita diferença, principalmente no celular.
// (Para ver os arquivos separados ao mexer no código, abra o servidor com DISTOPIA_SEPARADO=1.)

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8',
};
const resumo = (b) => crypto.createHash('sha1').update(b).digest('hex').slice(0, 12);
const PARA_SEMPRE = 'public, max-age=31536000, immutable'; // o endereço muda junto com o conteúdo (?v=...)
const UM_MES = 'public, max-age=2592000';
const CONFERIR = 'no-cache'; // guarda, mas pergunta se mudou

module.exports = function criarPagina(publica) {
  // ---------- Todos os arquivos que valem a pena comprimir ----------
  const arquivos = new Map(); // "/jogos/kart.js" -> caminho no disco
  (function olhar(pasta, url) {
    for (const d of fs.readdirSync(pasta, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (d.isDirectory()) olhar(path.join(pasta, d.name), url + d.name + '/');
      else if (TIPOS[path.extname(d.name)]) arquivos.set(url + d.name, path.join(pasta, d.name));
    }
  })(publica, '/');
  const ler = (url) => fs.readFileSync(arquivos.get(url) || path.join(publica, url), 'utf8');

  // Muda quando qualquer arquivo muda. Quem ficou com a página aberta durante uma atualização recarrega sozinho.
  const versao = (() => {
    const h = crypto.createHash('sha1');
    for (const [url, arq] of arquivos) if (/\.(js|css|html|svg)$/.test(url) && !url.startsWith('/vendor/')) h.update(url).update(fs.readFileSync(arq));
    return h.digest('hex').slice(0, 12);
  })();

  // ---------- Junta ----------
  const prontos = new Map(); // endereço -> { tipo, corpo, guardar }
  function juntar() {
    const comIcones = (t) => t.replaceAll('/icones.svg#', `/icones.svg?v=${versao}#`);
    const pedaco = (url) => {
      if (url.startsWith('/socket.io/')) return fs.readFileSync(path.join(path.dirname(require.resolve('socket.io/package.json')), 'client-dist', path.basename(url)), 'utf8').replace(/\n\/\/# sourceMappingURL=.*/, '');
      return ler(url);
    };
    const estilos = [], scripts = [];
    let html = ler('/index.html')
      .replace(/[ \t]*<link rel="stylesheet" href="([^":]+)">\r?\n/g, (_, u) => { estilos.push('/' + u.replace(/^\//, '')); return estilos.length === 1 ? '<!--estilo-->' : ''; })
      .replace(/<script src="([^":]+)"><\/script>\r?\n/g, (_, u) => { scripts.push('/' + u.replace(/^\//, '')); return scripts.length === 1 ? '<!--script-->' : ''; });
    if (!estilos.length || !scripts.length) throw new Error('não achei os arquivos no index.html');
    const css = estilos.map((u) => ler(u)).join('\n');
    const js = "'use strict';\n" + comIcones(scripts.map((u) => `/* ${u} */\n${pedaco(u)}\n;`).join('\n'));
    const endereco = (nome, corpo) => { const u = `${nome}?v=${resumo(corpo)}`; prontos.set(nome, { tipo: TIPOS[path.extname(nome)], corpo: Buffer.from(corpo), guardar: PARA_SEMPRE }); return u; };
    html = comIcones(html)
      .replace('<!--estilo-->', `  <link rel="stylesheet" href="${endereco('/distopia.css', css)}">\n`)
      .replace('<!--script-->', `<script src="${endereco('/distopia.js', js)}"></script>\n`);
    prontos.set('/', { tipo: TIPOS['.html'], corpo: Buffer.from(html), guardar: CONFERIR });
    prontos.set('/index.html', prontos.get('/'));
  }
  if (!process.env.DISTOPIA_SEPARADO) {
    try { juntar(); } catch (e) { prontos.clear(); console.warn('  Vou mandar os arquivos separados (' + e.message + ').'); }
  }

  // ---------- Comprime (uma vez cada) ----------
  function comprimir(item, jeito) {
    item[jeito] ??= new Promise((ok) => {
      const fim = (erro, menor) => ok(erro || menor.length > item.corpo.length * 0.95 ? null : menor);
      if (jeito === 'gzip') zlib.gzip(item.corpo, { level: 9 }, fim);
      else zlib.brotliCompress(item.corpo, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: item.corpo.length > 1e6 ? 6 : 10, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: item.corpo.length } }, fim);
    });
    return item[jeito];
  }
  for (const item of new Set(prontos.values())) { comprimir(item, 'br'); comprimir(item, 'gzip'); } // já deixa pronto para o primeiro que abrir

  const lidos = new Map(); // endereço -> { mudouEm, tipo, corpo }
  function arquivo(url) {
    const caminho = arquivos.get(url);
    if (!caminho) return null;
    const { mtimeMs } = fs.statSync(caminho);
    let item = lidos.get(url);
    if (!item || item.mudouEm !== mtimeMs) lidos.set(url, (item = { mudouEm: mtimeMs, tipo: TIPOS[path.extname(url)], corpo: fs.readFileSync(caminho) }));
    return item;
  }

  async function entregar(req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let item;
    try { item = prontos.get(req.path) || arquivo(req.path); } catch { /* arquivo saiu do lugar */ }
    if (!item) return next();
    item.etag ??= '"' + resumo(item.corpo) + '"';
    const guardar = item.guardar || (req.query.v ? PARA_SEMPRE : req.path.startsWith('/vendor/') ? UM_MES : CONFERIR);
    res.set({ 'Content-Type': item.tipo, 'Cache-Control': guardar, Vary: 'Accept-Encoding', ETag: item.etag });
    if (req.fresh) return res.status(304).end();
    const jeito = req.acceptsEncodings('br', 'gzip');
    const menor = jeito && (await comprimir(item, jeito));
    if (menor) res.set('Content-Encoding', jeito);
    res.send(menor || item.corpo);
  }

  // ---------- "Colocar na tela inicial" do celular ----------
  function manifesto(nome) {
    let tamanho = 'any', tipo = 'image/png';
    try {
      const b = fs.readFileSync(path.join(publica, 'logo.png'));
      if (b.toString('ascii', 1, 4) === 'PNG') tamanho = `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; else tipo = undefined;
    } catch { /* sem logo */ }
    return {
      name: nome, short_name: nome.length > 12 ? nome.split(' ')[0] : nome, id: '/', start_url: '/', scope: '/', lang: 'pt-BR',
      display: 'standalone', background_color: '#130e16', theme_color: '#2a1f31',
      icons: ['any', 'maskable'].map((purpose) => ({ src: '/logo.png', sizes: tamanho, type: tipo, purpose })),
    };
  }

  // figuras, fontes e sons: o navegador guarda por um tempo
  const guardarFiguras = (res, caminho) => {
    const url = '/' + path.relative(publica, caminho).replaceAll('\\', '/');
    if (/^\/(fontes|cartas)\//.test(url)) res.set('Cache-Control', UM_MES);
    else if (url === '/logo.png') res.set('Cache-Control', 'public, max-age=0, stale-while-revalidate=2592000'); // mostra a guardada e já busca a nova
  };

  return { versao, entregar, manifesto, guardarFiguras };
};
