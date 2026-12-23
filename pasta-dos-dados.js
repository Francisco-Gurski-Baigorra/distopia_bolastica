'use strict';
// Os dados (contas, mensagens, figurinhas, fotos, horas e a chave do link) ficam FORA da pasta do programa,
// na pasta do usuário do computador. Assim dá para apagar a pasta do programa e colocar uma versão nova
// sem perder nada.
const os = require('os');
const path = require('path');

module.exports = function pastaDosDados() {
  if (process.env.DISTOPIA_DADOS) return path.resolve(process.env.DISTOPIA_DADOS);
  const casa = os.homedir();
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(casa, 'AppData', 'Roaming'), 'Distopia Bolastica');
  if (process.platform === 'darwin') return path.join(casa, 'Library', 'Application Support', 'Distopia Bolastica');
  return path.join(process.env.XDG_DATA_HOME || path.join(casa, '.local', 'share'), 'distopia-bolastica');
};
