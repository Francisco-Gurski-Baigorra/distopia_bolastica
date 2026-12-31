'use strict';
// Monta o programa do PC a partir do Electron oficial.
//
//   npm install
//   node montar.js            cria saida/programa (pronto para rodar) e saida/Distopia-Bolastica.exe (o instalador)
//   node montar.js --linux    cria saida/programa-linux, para testar no Linux
//
// O instalador é feito pelo NSIS (makensis): no Windows, https://nsis.sourceforge.io; no Linux, o pacote "nsis".

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const AQUI = __dirname, PROGRAMA = path.join(AQUI, '..'), RAIZ = path.join(PROGRAMA, '..');
const LINUX = process.argv.includes('--linux');
const SAIDA = path.resolve(process.env.SAIDA || path.join(AQUI, 'saida'));
const PRONTO = path.join(SAIDA, LINUX ? 'programa-linux' : 'programa');
const NOME = 'Distopia Bolastica';
const versao = require('../package.json').version;
const copiar = (de, para, filtro) => fs.cpSync(de, para, { recursive: true, filter: filtro });
const peca = (...p) => path.join(AQUI, 'node_modules', ...p);
if (!fs.existsSync(peca('electron'))) { console.error('Rode "npm install" nesta pasta primeiro.'); process.exit(1); }

(async () => {
  // 1. O Electron oficial, conferido com os números de verificação que vêm no pacote dele
  const checksums = JSON.parse(fs.readFileSync(peca('electron', 'checksums.json'), 'utf8'));
  const versaoElectron = JSON.parse(fs.readFileSync(peca('electron', 'package.json'), 'utf8')).version;
  const { downloadArtifact } = await import('@electron/get');
  console.log('Electron', versaoElectron);
  const zip = await downloadArtifact({ version: versaoElectron, artifactName: 'electron', platform: LINUX ? 'linux' : 'win32', arch: 'x64', checksums });
  fs.rmSync(PRONTO, { recursive: true, force: true });
  fs.mkdirSync(PRONTO, { recursive: true });
  if (process.platform === 'win32') execFileSync('tar', ['-xf', zip, '-C', PRONTO]); else execFileSync('unzip', ['-q', zip, '-d', PRONTO]);

  // 2. Tira o que o Distopia não usa: os outros idiomas dos menus internos e as ferramentas de WebGPU
  for (const f of fs.readdirSync(path.join(PRONTO, 'locales'))) if (!/^(pt-BR|en-US)\.pak$/.test(f)) fs.rmSync(path.join(PRONTO, 'locales', f));
  for (const f of ['dxcompiler.dll', 'resources/default_app.asar']) fs.rmSync(path.join(PRONTO, f), { force: true });

  // 3. O nosso código e as peças do servidor (express e socket.io), num arquivo só
  const app = path.join(SAIDA, 'app');
  fs.rmSync(app, { recursive: true, force: true });
  for (const f of fs.readdirSync(PROGRAMA)) if (f !== 'montar') copiar(path.join(PROGRAMA, f), path.join(app, f));
  for (const [de, para] of [['logo.png', 'logo.png'], ['fontes/fredoka.woff2', 'fredoka.woff2'], ['fontes/nunito.woff2', 'nunito.woff2']]) fs.copyFileSync(path.join(RAIZ, 'public', de), path.join(app, 'telas', para));
  const pecas = path.join(app, 'pecas', 'node_modules'), jaFoi = new Set();
  const levar = (nome, desde) => { // a peça e tudo de que ela precisa
    let onde = null;
    for (let p = desde; !onde && p !== path.dirname(p); p = path.dirname(p)) if (fs.existsSync(path.join(p, 'node_modules', nome, 'package.json'))) onde = path.join(p, 'node_modules', nome);
    if (!onde || nome.startsWith('@types/') || nome === 'undici-types' || jaFoi.has(nome)) return;
    jaFoi.add(nome);
    copiar(onde, path.join(pecas, nome), (de) => !/(\.d\.[cm]?ts|\.map|\.md|\.ts)$/i.test(de) && !/[\\/](test|docs|example|examples|\.github)$/.test(de));
    for (const d of Object.keys(JSON.parse(fs.readFileSync(path.join(onde, 'package.json'), 'utf8')).dependencies || {})) levar(d, onde);
  };
  for (const p of ['express', 'socket.io']) levar(p, AQUI);
  // a "tecla global" (só Windows): a peça oficial já pronta, sem o código-fonte dela
  if (!LINUX) {
    const para = path.join(app, 'node_modules');
    const soPronta = (de) => !/[\\/](build|vendor|doc|lib)$/.test(de) && (fs.statSync(de).isDirectory() || /\.(c?js|json|node)$|LICENSE/.test(de));
    copiar(peca('koffi'), path.join(para, 'koffi'), soPronta);
    copiar(peca('@koromix', 'koffi-win32-x64'), path.join(para, '@koromix', 'koffi-win32-x64'), soPronta);
  }
  const asar = await import('@electron/asar');
  await asar.createPackageWithOptions(app, path.join(PRONTO, 'resources', 'app.asar'), { unpack: '**/*.node' });

  // 4. O executável: nome, ícone, versão e travas de segurança
  const exe = path.join(PRONTO, LINUX ? 'distopia' : NOME + '.exe');
  fs.renameSync(path.join(PRONTO, LINUX ? 'electron' : 'electron.exe'), exe);
  if (!LINUX) {
    const ResEdit = await import('resedit');
    const pe = ResEdit.NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true });
    const res = ResEdit.NtExecutableResource.from(pe);
    const ico = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(PROGRAMA, 'telas', 'icone.ico')));
    const grupo = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)[0];
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, grupo.id, grupo.lang, ico.icons.map((i) => i.data));
    const v = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
    const [a, b, c] = versao.split('.').map(Number);
    v.setFileVersion(a, b, c, 0, 1033);
    v.setProductVersion(a, b, c, 0, 1033);
    v.setStringValues({ lang: 1033, codepage: 1200 }, { FileDescription: NOME, ProductName: NOME, CompanyName: NOME, InternalName: NOME, OriginalFilename: NOME + '.exe', LegalCopyright: 'Feito com Electron e Chromium. Veja LICENSE e LICENSES.chromium.html.' });
    v.removeStringValue({ lang: 1033, codepage: 1200 }, 'SquirrelAwareVersion');
    v.outputToResourceEntries(res.entries);
    res.outputResource(pe);
    fs.writeFileSync(exe, Buffer.from(pe.generate()));
  }
  const { flipFuses, FuseVersion, FuseV1Options } = await import('@electron/fuses');
  await flipFuses(exe, { version: FuseVersion.V1, [FuseV1Options.RunAsNode]: false, [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false, [FuseV1Options.EnableNodeCliInspectArguments]: false, [FuseV1Options.OnlyLoadAppFromAsar]: true });
  console.log('Pronto:', PRONTO);
  if (LINUX || process.argv.includes('--sem-instalador')) return;

  // 5. O instalador
  // ("--rapido" comprime pouco: serve só para testar. O de verdade leva uns 10 minutos.)
  const kb = fs.readdirSync(PRONTO, { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).reduce((t, d) => t + fs.statSync(path.join(d.parentPath, d.name)).size, 0) / 1024;
  const opcoes = [`-DVERSAO=${versao}`, `-DTAMANHO=${Math.round(kb)}`, `-DSAIDA=${path.relative(AQUI, SAIDA) || '.'}`, ...(process.argv.includes('--rapido') ? ['-DRAPIDO'] : [])];
  execFileSync(process.env.MAKENSIS || 'makensis', ['-V2', ...opcoes, path.join(AQUI, 'instalador.nsi')], { stdio: 'inherit' });
  const instalador = path.join(SAIDA, 'Distopia-Bolastica.exe'), tamanho = fs.statSync(instalador).size;
  console.log(`Instalador: ${instalador} (${(tamanho / 1048576).toFixed(1)} MB)`);
  if (tamanho >= 100 * 1048576) { console.error('Passou de 100 MB: o GitHub não aceita um arquivo desse tamanho.'); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
