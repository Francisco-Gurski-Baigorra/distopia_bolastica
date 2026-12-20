'use strict';
// Gerenciador de jogos: no máximo um jogo aberto por sala de voz.
// Cada jogo é um módulo com: nome, criar(ctx, quemAbriu), acao(jogo, id, acao, dados),
// visao(jogo, id), sair(jogo, id) e destruir(jogo). O ctx dá ferramentas para o jogo
// falar com quem está na sala.

const TIPOS = {
  palavras: require('./palavras'),
  bola: require('./bola'),
  kart: require('./kart'),
};

module.exports = function iniciarJogos(io, usuarios) {
  const ativos = new Map(); // canal -> { tipo, modulo, jogo }

  const membros = (canal) => [...usuarios.values()].filter((u) => u.voz === canal);

  function enviar(canal) {
    const a = ativos.get(canal);
    for (const u of membros(canal)) {
      io.to(u.id).emit('jogo', a ? { canal, tipo: a.tipo, estado: a.modulo.visao(a.jogo, u.id) } : { canal, tipo: null });
    }
  }

  function contexto(canal) {
    return {
      canal,
      enviar: () => enviar(canal),
      evento: (nome, dados) => io.to(canal).emit('jogo-evento', { canal, nome, dados }),
      aviso: (texto) => io.to(canal).emit('aviso', texto),
      avisar: (id, texto) => io.to(id).emit('aviso', texto),
      nome: (id) => (usuarios.get(id) ? usuarios.get(id).nome : '?'),
      membros: () => membros(canal).map((u) => ({ id: u.id, nome: u.nome })),
      naSala: (id) => !!usuarios.get(id) && usuarios.get(id).voz === canal,
    };
  }

  function fechar(canal, quem) {
    const a = canal && ativos.get(canal);
    if (!a) return;
    try { if (a.modulo.destruir) a.modulo.destruir(a.jogo); } catch (e) { console.error(e); }
    ativos.delete(canal);
    if (quem) io.to(canal).emit('aviso', `🎮 ${quem} fechou o jogo`);
    enviar(canal);
  }

  function conectar(socket, eu) {
    socket.on('jogo-abrir', (tipo) => {
      const canal = eu.voz;
      if (!canal || !Object.prototype.hasOwnProperty.call(TIPOS, tipo)) return;
      if (ativos.has(canal)) return socket.emit('aviso', 'Já tem um jogo aberto nessa sala.');
      const modulo = TIPOS[tipo];
      const jogo = modulo.criar(contexto(canal), socket.id);
      ativos.set(canal, { tipo, modulo, jogo });
      io.to(canal).emit('aviso', `🎮 ${eu.nome} abriu ${modulo.nome}!`);
      enviar(canal);
    });

    socket.on('jogo-acao', (acao, dados) => {
      const a = eu.voz && ativos.get(eu.voz);
      if (!a) return;
      try {
        a.modulo.acao(a.jogo, socket.id, String(acao), dados && typeof dados === 'object' ? dados : {});
      } catch (e) {
        console.error('Erro no jogo:', e);
      }
    });

    socket.on('jogo-fechar', () => fechar(eu.voz, eu.nome));

    // Posição do kart: chega muitas vezes por segundo, vai direto para os outros
    socket.on('kart-pos', (p) => {
      const a = eu.voz && ativos.get(eu.voz);
      if (a && a.tipo === 'kart') a.modulo.posicao(a.jogo, socket.id, p, socket);
    });
  }

  function entrouNaSala(socket, canal) {
    const a = ativos.get(canal);
    socket.emit('jogo', a ? { canal, tipo: a.tipo, estado: a.modulo.visao(a.jogo, socket.id) } : { canal, tipo: null });
    if (a) enviar(canal); // os outros veem o novo participante
  }

  function saiuDaSala(id, canal) {
    const a = ativos.get(canal);
    if (!a) return;
    try { if (a.modulo.sair) a.modulo.sair(a.jogo, id); } catch (e) { console.error(e); }
    if (!membros(canal).length) fechar(canal);
    else enviar(canal);
  }

  return { conectar, entrouNaSala, saiuDaSala };
};
