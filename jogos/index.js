'use strict';
// Gerenciador de jogos: no máximo um jogo aberto por sala de voz.
// Cada jogo é um módulo com: nome, criar(ctx, quemAbriu), acao(jogo, id, acao, dados),
// visao(jogo, id), e opcionalmente sair(jogo, id), destruir(jogo), participantes(jogo).
// O ctx dá ferramentas para o jogo falar com quem está na sala.

const TIPOS = {
  palavras: require('./palavras'),
  bola: require('./bola'),
  kart: require('./kart'),
  truco: require('./truco'),
};

module.exports = function iniciarJogos(io, usuarios, ganchos = {}) {
  const ativos = new Map(); // canal -> { tipo, modulo, jogo }

  const membros = (canal) => [...usuarios.values()].filter((u) => u.voz === canal);

  function enviar(canal) {
    const a = ativos.get(canal);
    for (const u of membros(canal)) {
      io.to(u.id).emit('jogo', a ? { canal, tipo: a.tipo, estado: a.modulo.visao(a.jogo, u.id) } : { canal, tipo: null });
    }
  }

  function contexto(canal, tipo) {
    return {
      canal,
      enviar: () => enviar(canal),
      evento: (nome, dados) => io.to(canal).emit('jogo-evento', { canal, nome, dados }),
      eventoPara: (id, nome, dados) => io.to(id).emit('jogo-evento', { canal, nome, dados }),
      // para mensagens muito frequentes (posições): se a internet engasgar, pula em vez de acumular
      eventoVolatil: (nome, dados) => io.to(canal).volatile.emit('jogo-evento', { canal, nome, dados }),
      aviso: (texto, icone = 'gamepad-2') => io.to(canal).emit('aviso', { texto, icone }),
      avisar: (id, texto, icone = 'info') => io.to(id).emit('aviso', { texto, icone }),
      nome: (id) => (usuarios.get(id) ? usuarios.get(id).nome : '?'),
      membros: () => membros(canal).map((u) => ({ id: u.id, nome: u.nome })),
      naSala: (id) => !!usuarios.get(id) && usuarios.get(id).voz === canal,
      vitoria: (ids) => { for (const id of ids) if (ganchos.vitoria) ganchos.vitoria(id, tipo); },
    };
  }

  function fechar(canal, quem) {
    const a = canal && ativos.get(canal);
    if (!a) return;
    try { if (a.modulo.destruir) a.modulo.destruir(a.jogo); } catch (e) { console.error(e); }
    ativos.delete(canal);
    if (quem) io.to(canal).emit('aviso', { texto: `${quem} fechou o jogo`, icone: 'gamepad-2' });
    enviar(canal);
  }

  function estaJogando(id) {
    const u = usuarios.get(id);
    const a = u && u.voz && ativos.get(u.voz);
    if (!a) return false;
    if (!a.modulo.participantes) return true;
    try { return a.modulo.participantes(a.jogo).includes(id); } catch { return false; }
  }

  function conectar(socket, eu) {
    socket.on('jogo-abrir', (tipo) => {
      const canal = eu.voz;
      if (!canal || !Object.prototype.hasOwnProperty.call(TIPOS, tipo)) return;
      if (ativos.has(canal)) return socket.emit('aviso', { texto: 'Já tem um jogo aberto nessa sala.', icone: 'gamepad-2' });
      const modulo = TIPOS[tipo];
      const jogo = modulo.criar(contexto(canal, tipo), socket.id);
      ativos.set(canal, { tipo, modulo, jogo });
      io.to(canal).emit('aviso', { texto: `${eu.nome} abriu ${modulo.nome}!`, icone: 'gamepad-2' });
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
    try { if (a && a.modulo.entrou) a.modulo.entrou(a.jogo, socket.id); } catch (e) { console.error(e); }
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

  return { conectar, entrouNaSala, saiuDaSala, estaJogando };
};
