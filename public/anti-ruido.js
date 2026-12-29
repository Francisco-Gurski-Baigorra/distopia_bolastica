'use strict';
// Anti-ruído do microfone. O filtro (anti-ruido-motor.js) roda no computador de quem fala, então nada
// a mais passa pela internet. Só baixa (uns 3,5 MB) na primeira vez que alguém liga; depois fica guardado.
const AntiRuido = (() => {
  const funciona = typeof AudioWorkletNode !== 'undefined' && typeof WebAssembly === 'object';
  let modulo = null; // promessa do filtro baixado

  async function baixar() {
    const r = await fetch('/vendor/rnnoise.wasm');
    if (!r.ok) throw new Error('não consegui baixar o filtro');
    return WebAssembly.compile(await r.arrayBuffer());
  }

  // Deixa um filtro pronto, ainda sem microfone:
  //   entrar(track)  liga um microfone nele
  //   track          o som limpo, que vai para a call
  //   desligar()     joga fora
  // "aoParar" avisa se ele parar no meio (para ninguém ficar sem voz).
  async function criar(aoParar) {
    if (!funciona) throw new Error('navegador sem suporte');
    modulo ??= baixar().catch((e) => { modulo = null; throw e; });
    const pronto = await modulo;
    const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' }); // o filtro só entende 48 kHz
    let ligado = true;
    let fonte = null;
    const desligar = () => {
      if (!ligado) return;
      ligado = false;
      ctx.close().catch(() => {});
    };
    try {
      await ctx.audioWorklet.addModule('/anti-ruido-motor.js');
      const filtro = new AudioWorkletNode(ctx, 'anti-ruido', {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
        channelCount: 1, channelCountMode: 'explicit', processorOptions: { modulo: pronto },
      });
      const saida = ctx.createMediaStreamDestination();
      saida.channelCount = 1;
      const falhou = () => { if (ligado) { desligar(); aoParar(); } };
      filtro.onprocessorerror = falhou;
      filtro.connect(saida);
      await andando(ctx);
      // se o computador dormir ou trocar de fone, o motor pode pausar: tenta retomar, e se não der, volta para o som normal
      ctx.onstatechange = () => { if (ligado && ctx.state !== 'running') andando(ctx).catch(falhou); };
      return {
        track: saida.stream.getAudioTracks()[0],
        entrar(track) {
          fonte?.disconnect();
          fonte = ctx.createMediaStreamSource(new MediaStream([track]));
          fonte.connect(filtro);
        },
        desligar,
      };
    } catch (e) {
      desligar();
      throw e;
    }
  }
  // O navegador só deixa o áudio andar depois de um clique na página
  async function andando(ctx) {
    if (ctx.state === 'running') return;
    ctx.resume().catch(() => {});
    for (let i = 0; i < 30 && ctx.state !== 'running'; i++) await new Promise((r) => setTimeout(r, 50));
    if (ctx.state !== 'running') throw Object.assign(new Error('o áudio não começou'), { precisaDeClique: true });
  }

  return { funciona, criar };
})();
