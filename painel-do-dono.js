'use strict';
// Conversa entre o servidor e o painel do dono, quando quem abriu o servidor foi o programa do PC.
// (na janela preta, os mesmos comandos continuam sendo digitados: ver o fim do server.js)
// O pedido chega só pelo processo que abriu o servidor: pela internet não dá para chegar aqui.

module.exports = function painelDoDono({ contas, online, nome, versao, pastaDados }) {
  const programa = process.parentPort;
  if (!programa) return { mudou() {} };

  const fazer = {
    estado: () => ({ nome, versao, pastaDados, online: online(), contas: contas.total(), cadastro: contas.cadastro() }),
    contas: () => contas.listar(),
    'nova-senha': ({ usuario, senha }) => contas.definirSenha(usuario, senha),
    apagar: ({ usuario }) => ({ usuario: contas.apagar(usuario) }),
    cadastro: ({ aberto }) => ({ aberto: contas.cadastro(!!aberto) }),
  };
  programa.on('message', async ({ data }) => {
    if (!data || !Object.hasOwn(fazer, data.cmd)) return;
    let dados;
    try { dados = await fazer[data.cmd](data.dados || {}); } catch (e) { dados = { erro: e.message }; }
    programa.postMessage({ resposta: data.id, dados });
  });

  let vez = null;
  return { mudou() { vez ??= setTimeout(() => { vez = null; programa.postMessage({ aviso: 'mudou' }); }, 300); } };
};
