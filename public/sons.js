'use strict';
// Sons do Distopia Bolastica: tudo é sintetizado na hora pelo navegador (Web Audio),
// sem arquivos e sem música de ninguém. Aqui ficam os efeitos, as trilhas dos jogos,
// a soundboard e os famosos puns de entrar e sair da call.

const Som = (() => {
  let ctx = null;
  let mestre, busEfeitos, busTrilha, ruidoBuf = null;
  let surdo = false;

  const lerVol = (chave, padrao) => {
    try {
      const v = localStorage.getItem(chave);
      return v === null ? padrao : Math.max(0, Math.min(1, Number(v) / 100));
    } catch { return padrao; }
  };

  function contexto() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      mestre = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 4;
      mestre.connect(comp).connect(ctx.destination);
      busEfeitos = ctx.createGain();
      busTrilha = ctx.createGain();
      busEfeitos.connect(mestre);
      busTrilha.connect(mestre);
      aplicarVolumes();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function aplicarVolumes() {
    if (!ctx) return;
    mestre.gain.value = surdo ? 0 : 1;
    busEfeitos.gain.value = lerVol('vol-efeitos', 0.7);
    busTrilha.gain.value = lerVol('vol-trilha', 0.45) * (localStorage.getItem('trilha-ligada') === 'nao' ? 0 : 1);
  }

  function ruido() {
    contexto();
    if (!ruidoBuf) {
      ruidoBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = ruidoBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return ruidoBuf;
  }

  // ---------- Peças básicas ----------
  // envelope: sobe em "ataque" segundos e cai até sumir em "dur"
  function env(g, t, vol, ataque, dur) {
    g.gain.value = 0.0001; // sem isto, às vezes escapava um estalinho antes da nota começar
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + ataque);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  function tom({ f, f2, tipo = 'sine', dur = 0.2, vol = 0.3, ataque = 0.005, quando = 0, destino, filtro, q = 1, detune = 0 }) {
    const c = contexto();
    const t = c.currentTime + quando;
    const o = c.createOscillator();
    o.type = tipo;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    o.detune.value = detune;
    const g = c.createGain();
    env(g, t, vol, ataque, dur);
    let no = o;
    if (filtro) {
      const fl = c.createBiquadFilter();
      fl.type = 'lowpass';
      fl.frequency.value = filtro;
      fl.Q.value = q;
      o.connect(fl);
      no = fl;
    }
    no.connect(g).connect(destino || busEfeitos);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  function chiado({ dur = 0.2, vol = 0.3, tipo = 'bandpass', f = 1000, f2, q = 1, ataque = 0.003, quando = 0, destino }) {
    const c = contexto();
    const t = c.currentTime + quando;
    const s = c.createBufferSource();
    s.buffer = ruido();
    s.loop = true;
    const fl = c.createBiquadFilter();
    fl.type = tipo;
    fl.frequency.setValueAtTime(f, t);
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
    fl.Q.value = q;
    const g = c.createGain();
    env(g, t, vol, ataque, dur);
    s.connect(fl).connect(g).connect(destino || busEfeitos);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  const nota = (n) => {
    // "C4", "F#5", "Bb3" -> frequência
    const m = /^([A-G])([#b]?)(-?\d)$/.exec(n);
    if (!m) return 440;
    const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    const midi = (Number(m[3]) + 1) * 12 + base;
    return 440 * Math.pow(2, (midi - 69) / 12);
  };
  const midiF = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  // ---------- Efeitos ----------
  const efeitos = {
    clique() { tom({ f: 900, f2: 600, tipo: 'triangle', dur: 0.05, vol: 0.2 }); },
    pop() { tom({ f: 420, f2: 900, tipo: 'sine', dur: 0.09, vol: 0.25 }); },
    mensagem() { tom({ f: 660, tipo: 'sine', dur: 0.12, vol: 0.12 }); tom({ f: 990, tipo: 'sine', dur: 0.16, vol: 0.1, quando: 0.06 }); },
    mencao() { [880, 1175, 1568].forEach((f, i) => tom({ f, tipo: 'triangle', dur: 0.18, vol: 0.18, quando: i * 0.07 })); },
    virarCarta() { chiado({ dur: 0.08, vol: 0.35, f: 3000, f2: 900, q: 0.8 }); tom({ f: 300, f2: 180, tipo: 'triangle', dur: 0.08, vol: 0.15, quando: 0.03 }); },
    acerto() { [523, 659, 784].forEach((f, i) => tom({ f: f * 1.5, tipo: 'triangle', dur: 0.22, vol: 0.2, quando: i * 0.08 })); },
    erro() { tom({ f: 220, f2: 150, tipo: 'square', dur: 0.35, vol: 0.12, filtro: 900 }); },
    coringa() { [784, 988, 1175, 1568, 1976].forEach((f, i) => tom({ f, tipo: 'sine', dur: 0.3, vol: 0.14, quando: i * 0.05 })); },
    explosao() {
      chiado({ dur: 1.4, vol: 0.8, tipo: 'lowpass', f: 2500, f2: 80, q: 0.5 });
      tom({ f: 90, f2: 30, tipo: 'sine', dur: 1.0, vol: 0.7 });
    },
    dica() { tom({ f: 1046, tipo: 'sine', dur: 0.6, vol: 0.18 }); tom({ f: 1568, tipo: 'sine', dur: 0.5, vol: 0.08, quando: 0.01 }); },
    tique() { tom({ f: 1200, tipo: 'square', dur: 0.03, vol: 0.08, filtro: 3000 }); },
    tiqueForte() { tom({ f: 800, tipo: 'square', dur: 0.06, vol: 0.14, filtro: 2500 }); },
    vitoria() {
      const seq = [[523, 0], [659, 0.12], [784, 0.24], [1046, 0.36], [784, 0.5], [1046, 0.62]];
      seq.forEach(([f, q]) => tom({ f, tipo: 'square', dur: 0.2, vol: 0.12, quando: q, filtro: 3500 }));
      tom({ f: 523, tipo: 'triangle', dur: 0.9, vol: 0.15, quando: 0.62 });
    },
    derrota() { [392, 370, 349, 330].forEach((f, i) => tom({ f, tipo: 'triangle', dur: 0.4, vol: 0.15, quando: i * 0.28 })); },
    apito(longo) {
      const c = contexto();
      const t = c.currentTime;
      const o = c.createOscillator();
      o.frequency.value = 2600;
      const lfo = c.createOscillator();
      lfo.frequency.value = 28;
      const lg = c.createGain();
      lg.gain.value = 120;
      lfo.connect(lg).connect(o.frequency);
      const g = c.createGain();
      const d = longo ? 0.9 : 0.35;
      env(g, t, 0.12, 0.01, d);
      o.connect(g).connect(busEfeitos);
      o.start(t); lfo.start(t); o.stop(t + d + 0.05); lfo.stop(t + d + 0.05);
    },
    chute(forca = 1) {
      tom({ f: 140, f2: 60, tipo: 'sine', dur: 0.12, vol: Math.min(0.6, 0.25 + forca * 0.3) });
      chiado({ dur: 0.05, vol: 0.2 * forca, f: 1800, q: 1 });
    },
    torcida() {
      chiado({ dur: 2.6, vol: 0.32, f: 900, f2: 1400, q: 0.6, ataque: 0.35 });
      chiado({ dur: 2.2, vol: 0.18, f: 2500, q: 0.8, ataque: 0.3, quando: 0.1 });
    },
    bip(alto) { tom({ f: alto ? 1320 : 660, tipo: 'square', dur: alto ? 0.5 : 0.18, vol: 0.12, filtro: 4000 }); },
    turbo() { chiado({ dur: 0.7, vol: 0.35, tipo: 'bandpass', f: 400, f2: 3000, q: 1.5 }); tom({ f: 200, f2: 700, tipo: 'sawtooth', dur: 0.5, vol: 0.08, filtro: 1500 }); },
    roleta() { tom({ f: 1500 + Math.random() * 400, tipo: 'square', dur: 0.03, vol: 0.06, filtro: 4000 }); },
    pegouItem() { [880, 1320].forEach((f, i) => tom({ f, tipo: 'triangle', dur: 0.15, vol: 0.18, quando: i * 0.07 })); },
    splat() { chiado({ dur: 0.35, vol: 0.5, tipo: 'lowpass', f: 1200, f2: 200, q: 2 }); tom({ f: 180, f2: 70, tipo: 'sine', dur: 0.25, vol: 0.3 }); },
    lancar() { tom({ f: 300, f2: 900, tipo: 'sawtooth', dur: 0.25, vol: 0.1, filtro: 2000 }); chiado({ dur: 0.3, vol: 0.2, f: 2000, f2: 600 }); },
    atingido() { tom({ f: 600, f2: 120, tipo: 'square', dur: 0.5, vol: 0.12, filtro: 1800 }); chiado({ dur: 0.3, vol: 0.3, f: 800, q: 0.7 }); },
    escudo() { [600, 900, 1200].forEach((f, i) => tom({ f, tipo: 'sine', dur: 0.4, vol: 0.12, quando: i * 0.04 })); },
    fedor() { pumSintetizado('saida'); },
    volta() { [784, 1046].forEach((f, i) => tom({ f, tipo: 'triangle', dur: 0.25, vol: 0.18, quando: i * 0.12 })); },
    embaralhar() { for (let i = 0; i < 8; i++) chiado({ dur: 0.06, vol: 0.18, f: 2500 + i * 100, q: 1, quando: i * 0.045 }); },
    cartaMesa() { chiado({ dur: 0.07, vol: 0.4, f: 1500, f2: 500, q: 0.7 }); tom({ f: 140, tipo: 'sine', dur: 0.06, vol: 0.2, quando: 0.02 }); },
    grito() {
      // "TRUCO!": acorde forte e dramático
      [220, 277, 330, 440].forEach((f) => tom({ f, tipo: 'sawtooth', dur: 0.7, vol: 0.07, filtro: 2200, ataque: 0.01 }));
      tom({ f: 110, tipo: 'square', dur: 0.6, vol: 0.1, filtro: 800 });
      chiado({ dur: 0.25, vol: 0.25, f: 3000, q: 0.5 });
    },
    quero() { [440, 554, 659].forEach((f, i) => tom({ f, tipo: 'triangle', dur: 0.3, vol: 0.16, quando: i * 0.06 })); },
    naoQuero() { [392, 311].forEach((f, i) => tom({ f, tipo: 'triangle', dur: 0.35, vol: 0.16, quando: i * 0.15 })); },
    ponto() { tom({ f: 1318, tipo: 'square', dur: 0.08, vol: 0.08, filtro: 5000 }); tom({ f: 1760, tipo: 'square', dur: 0.25, vol: 0.08, filtro: 5000, quando: 0.08 }); },
  };

  // ---------- Soundboard ----------
  const soundboard = {
    buzina: { nome: 'Buzina', icone: 'megaphone', tocar() {
      [233, 293, 349].forEach((f) => tom({ f, tipo: 'sawtooth', dur: 1.1, vol: 0.09, filtro: 2500, ataque: 0.02 }));
      [233, 293, 349].forEach((f) => tom({ f: f * 2, tipo: 'square', dur: 1.0, vol: 0.03, filtro: 3000, ataque: 0.02 }));
    } },
    badumtss: { nome: 'Ba dum tss', icone: 'drum', tocar() {
      tom({ f: 180, f2: 90, tipo: 'sine', dur: 0.15, vol: 0.5 });
      tom({ f: 150, f2: 70, tipo: 'sine', dur: 0.15, vol: 0.5, quando: 0.18 });
      chiado({ dur: 0.9, vol: 0.35, tipo: 'highpass', f: 6000, q: 0.5, quando: 0.36 });
    } },
    fracasso: { nome: 'Fracasso', icone: 'thumbs-down', tocar() {
      [[392, 0], [370, 0.35], [349, 0.7], [330, 1.05]].forEach(([f, q], i) => {
        const c = contexto();
        const t = c.currentTime + q;
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f, t);
        if (i === 3) { const l = c.createOscillator(); l.frequency.value = 6; const lg = c.createGain(); lg.gain.value = 8; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + 1.2); }
        const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 1100;
        const g = c.createGain(); env(g, t, 0.14, 0.03, i === 3 ? 1.1 : 0.33);
        o.connect(fl).connect(g).connect(busEfeitos);
        o.start(t); o.stop(t + 1.2);
      });
    } },
    plateia: { nome: 'Plateia', icone: 'party-popper', tocar() {
      for (let i = 0; i < 40; i++) chiado({ dur: 0.05, vol: 0.3 * Math.random(), f: 1500 + Math.random() * 2000, q: 1.5, quando: Math.random() * 1.8 });
      chiado({ dur: 2.2, vol: 0.2, f: 1200, q: 0.4, ataque: 0.2 });
    } },
    pum: { nome: 'Pum', icone: 'wind', tocar() { pumSintetizado(Math.random() < 0.5 ? 'entrada' : 'saida'); } },
    grilo: { nome: 'Silêncio', icone: 'moon', tocar() {
      for (let k = 0; k < 4; k++) for (let i = 0; i < 3; i++) tom({ f: 4200, tipo: 'sine', dur: 0.04, vol: 0.06, quando: k * 0.55 + i * 0.06 });
    } },
    sirene: { nome: 'Sirene', icone: 'siren', tocar() {
      const c = contexto();
      const t = c.currentTime;
      const o = c.createOscillator(); o.type = 'square';
      for (let i = 0; i < 4; i++) { o.frequency.setValueAtTime(700, t + i * 0.5); o.frequency.linearRampToValueAtTime(1100, t + i * 0.5 + 0.25); o.frequency.linearRampToValueAtTime(700, t + i * 0.5 + 0.5); }
      const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 2000;
      const g = c.createGain(); env(g, t, 0.07, 0.05, 2);
      o.connect(fl).connect(g).connect(busEfeitos); o.start(t); o.stop(t + 2.05);
    } },
    drama: { nome: 'Drama', icone: 'flame', tocar() {
      [[0, 0.25], [0.3, 0.25], [0.6, 1.0]].forEach(([q, d], i) => {
        const base = i < 2 ? 220 : 207.65;
        [1, 1.19, 1.5].forEach((m) => tom({ f: base * m, tipo: 'sawtooth', dur: d, vol: 0.06, filtro: 2000, quando: q }));
        tom({ f: base / 2, tipo: 'square', dur: d, vol: 0.06, filtro: 600, quando: q });
      });
    } },
    boing: { nome: 'Boing', icone: 'sparkles', tocar() {
      const c = contexto(); const t = c.currentTime;
      const o = c.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(600, t + 0.15); o.frequency.exponentialRampToValueAtTime(300, t + 0.6);
      const l = c.createOscillator(); l.frequency.value = 14; const lg = c.createGain(); lg.gain.value = 40; l.connect(lg).connect(o.frequency);
      const g = c.createGain(); env(g, t, 0.3, 0.01, 0.7);
      o.connect(g).connect(busEfeitos); o.start(t); l.start(t); o.stop(t + 0.75); l.stop(t + 0.75);
    } },
    risada: { nome: 'Risada', icone: 'laugh', tocar() {
      for (let i = 0; i < 7; i++) {
        const f = 330 - i * 12;
        tom({ f, f2: f * 0.8, tipo: 'sawtooth', dur: 0.12, vol: 0.1, filtro: 1600, quando: i * 0.16 });
        chiado({ dur: 0.1, vol: 0.06, f: 1500, q: 2, quando: i * 0.16 });
      }
    } },
  };

  // ---------- Pum (entrar/sair da call) ----------
  function pumSintetizado(tipo, ctxAlt = null, destinoAlt = null) {
    const c = ctxAlt || contexto();
    const destino = destinoAlt || (ctxAlt ? c.destination : busEfeitos);
    const entrada = tipo === 'entrada';
    const t0 = c.currentTime + 0.02;
    const dur = entrada ? 0.5 : 1.25;
    const sorte = () => 0.85 + Math.random() * 0.3;
    const saida = c.createGain();
    saida.gain.setValueAtTime(0.0001, t0);
    saida.gain.exponentialRampToValueAtTime(0.5, t0 + 0.025);
    saida.gain.setValueAtTime(0.5, t0 + dur * (entrada ? 0.55 : 0.75));
    saida.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const filtro = c.createBiquadFilter();
    filtro.type = 'lowpass';
    filtro.Q.value = 7;
    filtro.frequency.setValueAtTime(entrada ? 500 : 1100, t0);
    filtro.frequency.linearRampToValueAtTime(entrada ? 1300 : 350, t0 + dur);
    const osc = c.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime((entrada ? 65 : 120) * sorte(), t0);
    osc.frequency.exponentialRampToValueAtTime((entrada ? 150 : 38) * sorte(), t0 + dur);
    const lfo = c.createOscillator();
    lfo.type = 'square';
    lfo.frequency.setValueAtTime((entrada ? 26 : 22) * sorte(), t0);
    lfo.frequency.linearRampToValueAtTime(entrada ? 38 : 11, t0 + dur);
    const lfoGanho = c.createGain();
    lfoGanho.gain.value = entrada ? 22 : 30;
    lfo.connect(lfoGanho).connect(osc.frequency);
    const bolha = c.createGain();
    bolha.gain.value = 0.55;
    const lfo2 = c.createOscillator();
    lfo2.frequency.value = (entrada ? 31 : 17) * sorte();
    const lfo2Ganho = c.createGain();
    lfo2Ganho.gain.value = 0.45;
    lfo2.connect(lfo2Ganho).connect(bolha.gain);
    const tamanho = Math.ceil(c.sampleRate * (dur + 0.1));
    const buf = c.createBuffer(1, tamanho, c.sampleRate);
    const dados = buf.getChannelData(0);
    for (let i = 0; i < tamanho; i++) dados[i] = Math.random() * 2 - 1;
    const rd = c.createBufferSource();
    rd.buffer = buf;
    const banda = c.createBiquadFilter();
    banda.type = 'bandpass';
    banda.frequency.value = 260;
    banda.Q.value = 1.2;
    const ruidoGanho = c.createGain();
    ruidoGanho.gain.value = entrada ? 0.35 : 0.5;
    rd.connect(banda).connect(ruidoGanho).connect(bolha);
    osc.connect(bolha).connect(filtro).connect(saida).connect(destino);
    for (const n of [osc, lfo, lfo2, rd]) { n.start(t0); n.stop(t0 + dur + 0.05); }
    if (!entrada) {
      const o2 = c.createOscillator();
      const g2 = c.createGain();
      o2.type = 'square';
      o2.frequency.setValueAtTime(90, t0 + dur + 0.12);
      o2.frequency.exponentialRampToValueAtTime(55, t0 + dur + 0.22);
      g2.gain.setValueAtTime(0.0001, t0 + dur + 0.12);
      g2.gain.exponentialRampToValueAtTime(0.5, t0 + dur + 0.13);
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.24);
      o2.connect(g2).connect(filtro);
      o2.start(t0 + dur + 0.12);
      o2.stop(t0 + dur + 0.26);
      saida.gain.setValueAtTime(0.0001, t0 + dur + 0.01);
      saida.gain.exponentialRampToValueAtTime(0.5, t0 + dur + 0.12);
      saida.gain.setValueAtTime(0.5, t0 + dur + 0.2);
      saida.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.3);
    }
  }

  // ---------- Instrumentos das trilhas ----------
  const inst = {
    baixo(f, t, d, v) {
      const c = ctx;
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const s = c.createOscillator(); s.type = 'sine'; s.frequency.value = f / 2;
      const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 700;
      const g = c.createGain(); env(g, t, 0.32 * v, 0.008, Math.max(0.15, d));
      const gs = c.createGain(); gs.gain.value = 0.5;
      o.connect(fl); s.connect(gs).connect(fl); fl.connect(g).connect(busTrilha);
      o.start(t); s.start(t); o.stop(t + d + 0.05); s.stop(t + d + 0.05);
    },
    baixoChip(f, t, d, v) {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
      const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 900;
      const g = ctx.createGain(); env(g, t, 0.13 * v, 0.005, Math.max(0.1, d * 0.9));
      o.connect(fl).connect(g).connect(busTrilha); o.start(t); o.stop(t + d + 0.05);
    },
    piano(f, t, d, v) {
      [0, 7].forEach((det) => {
        const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = det;
        const g = ctx.createGain(); env(g, t, 0.07 * v, 0.004, Math.min(1.2, d + 0.4));
        const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 2600;
        o.connect(fl).connect(g).connect(busTrilha); o.start(t); o.stop(t + d + 0.5);
      });
    },
    vibra(f, t, d, v) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 4;
      const trem = ctx.createOscillator(); trem.frequency.value = 5.5;
      const tg = ctx.createGain(); tg.gain.value = 0.25;
      const g = ctx.createGain(); env(g, t, 0.16 * v, 0.004, Math.min(1.6, d + 0.8));
      const g2 = ctx.createGain(); env(g2, t, 0.04 * v, 0.002, 0.25);
      const am = ctx.createGain(); am.gain.value = 0.8;
      trem.connect(tg).connect(am.gain);
      o.connect(am).connect(g).connect(busTrilha); o2.connect(g2).connect(busTrilha);
      [o, o2, trem].forEach((n) => { n.start(t); n.stop(t + d + 0.9); });
    },
    lead(f, t, d, v) {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
      const vib = ctx.createOscillator(); vib.frequency.value = 6; const vg = ctx.createGain(); vg.gain.value = f * 0.006;
      vib.connect(vg).connect(o.frequency);
      const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 3200;
      const g = ctx.createGain(); g.gain.value = 0.0001; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06 * v, t + 0.01);
      g.gain.setValueAtTime(0.06 * v, t + Math.max(0.02, d * 0.8)); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(fl).connect(g).connect(busTrilha); o.start(t); vib.start(t); o.stop(t + d + 0.05); vib.stop(t + d + 0.05);
    },
    arpejo(f, t, d, v) {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
      const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 2400;
      const g = ctx.createGain(); env(g, t, 0.035 * v, 0.003, Math.min(0.18, d));
      o.connect(fl).connect(g).connect(busTrilha); o.start(t); o.stop(t + d + 0.05);
    },
    gaita(f, t, d, v) {
      // acordeão: duas palhetas levemente desafinadas + tremolo
      const saida = ctx.createGain();
      saida.gain.value = 0.0001;
      saida.gain.setValueAtTime(0.0001, t);
      saida.gain.exponentialRampToValueAtTime(0.05 * v, t + 0.04);
      saida.gain.setValueAtTime(0.05 * v, t + Math.max(0.05, d - 0.06));
      saida.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.05);
      const bp = ctx.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 2400; bp.Q.value = 0.8;
      const trem = ctx.createOscillator(); trem.frequency.value = 5.2; const tg = ctx.createGain(); tg.gain.value = 0.18;
      const am = ctx.createGain(); am.gain.value = 0.85; trem.connect(tg).connect(am.gain);
      [-7, 7].forEach((det) => {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
        o.connect(bp); o.start(t); o.stop(t + d + 0.1);
      });
      const sub = ctx.createOscillator(); sub.type = 'square'; sub.frequency.value = f / 2; const sg = ctx.createGain(); sg.gain.value = 0.25;
      sub.connect(sg).connect(bp); sub.start(t); sub.stop(t + d + 0.1);
      bp.connect(am).connect(saida).connect(busTrilha); trem.start(t); trem.stop(t + d + 0.1);
    },
    violao(f, t, d, v) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const fl = ctx.createBiquadFilter(); fl.type = 'lowpass';
      fl.frequency.setValueAtTime(3200, t); fl.frequency.exponentialRampToValueAtTime(380, t + 0.35);
      const g = ctx.createGain(); env(g, t, 0.07 * v, 0.003, 0.9);
      o.connect(fl).connect(g).connect(busTrilha); o.start(t); o.stop(t + 1);
    },
    pad(f, t, d, v) {
      [-9, 9].forEach((det) => {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
        const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 900;
        const g = ctx.createGain(); g.gain.value = 0.0001; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.018 * v, t + 0.3);
        g.gain.setValueAtTime(0.018 * v, t + d * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.3);
        o.connect(fl).connect(g).connect(busTrilha); o.start(t); o.stop(t + d + 0.4);
      });
    },
    // bateria
    bumbo(t, v) { const o = ctx.createOscillator(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); const g = ctx.createGain(); env(g, t, 0.55 * v, 0.003, 0.22); o.connect(g).connect(busTrilha); o.start(t); o.stop(t + 0.25); },
    caixa(t, v) { chiado({ dur: 0.14, vol: 0.22 * v, f: 1900, q: 0.7, destino: busTrilha, quando: t - ctx.currentTime }); const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 190; const g = ctx.createGain(); env(g, t, 0.12 * v, 0.002, 0.08); o.connect(g).connect(busTrilha); o.start(t); o.stop(t + 0.1); },
    chimbal(t, v) { chiado({ dur: 0.04, vol: 0.1 * v, tipo: 'highpass', f: 7500, q: 0.7, destino: busTrilha, quando: t - ctx.currentTime }); },
    vassourinha(t, v) { chiado({ dur: 0.12, vol: 0.06 * v, tipo: 'bandpass', f: 4500, q: 0.6, ataque: 0.03, destino: busTrilha, quando: t - ctx.currentTime }); },
    palma(t, v) { for (let i = 0; i < 3; i++) chiado({ dur: 0.03, vol: 0.12 * v, f: 1400, q: 1, destino: busTrilha, quando: t - ctx.currentTime + i * 0.012 }); },
    chocalho(t, v) { chiado({ dur: 0.05, vol: 0.05 * v, tipo: 'bandpass', f: 6000, q: 1.5, destino: busTrilha, quando: t - ctx.currentTime }); },
    aro(t, v) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 820; const g = ctx.createGain(); env(g, t, 0.12 * v, 0.001, 0.05); o.connect(g).connect(busTrilha); o.start(t); o.stop(t + 0.06); },
    agogo(t, v, alto) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = alto ? 1240 : 930; const g = ctx.createGain(); env(g, t, 0.07 * v, 0.002, 0.18); o.connect(g).connect(busTrilha); o.start(t); o.stop(t + 0.2); },
  };

  // ---------- Acordes ----------
  const RAIZ = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
  const TIPOS = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], m7b5: [0, 3, 6, 10], dim: [0, 3, 6], sus4: [0, 5, 7], 6: [0, 4, 7, 9] };
  function acorde(nome, oitava = 4) {
    const m = /^([A-G][#b]?)(.*)$/.exec(nome);
    const raiz = (oitava + 1) * 12 + RAIZ[m[1]];
    return { raiz, notas: (TIPOS[m[2]] || TIPOS['']).map((i) => raiz + i) };
  }

  // ---------- Músicas ----------
  // Cada música: bpm, compassos (16 passos de semicolcheia cada), acordes por compasso,
  // padrões de baixo/acompanhamento/bateria e a melodia [passo global, nota, duração em passos].
  const MUSICAS = {
    detetive: {
      bpm: 88, swing: 0.62,
      acordes: ['Am7', 'Dm7', 'Bm7b5', 'E7', 'Am7', 'Fmaj7', 'Bm7b5', 'E7'],
      baixo: { inst: 'baixo', padrao: [[0, 0], [4, 2], [8, 1], [12, 3]] }, // [passo, índice da nota do acorde]
      comp: { inst: 'piano', passos: [6, 14], dur: 2 },
      bateria: { vassourinha: [0, 4, 8, 12], chimbal: [2, 6, 10, 14], aro: [4, 12], bumbo: [0] },
      melodia: { inst: 'vibra', notas: [
        [0, 'E5', 3], [4, 'C5', 2], [6, 'A4', 2], [8, 'B4', 4], [16, 'D5', 3], [20, 'F5', 2], [22, 'E5', 2], [24, 'D5', 6],
        [32, 'F5', 3], [36, 'D5', 2], [38, 'B4', 2], [40, 'C5', 4], [48, 'G#4', 3], [52, 'B4', 2], [54, 'D5', 2], [56, 'E5', 6],
        [64, 'A5', 3], [68, 'G5', 2], [70, 'E5', 2], [72, 'C5', 4], [80, 'A4', 3], [84, 'C5', 2], [86, 'E5', 2], [88, 'F5', 6],
        [96, 'E5', 2], [98, 'D5', 2], [100, 'C5', 2], [102, 'B4', 2], [104, 'A4', 4], [112, 'B4', 3], [116, 'G#4', 3], [120, 'E4', 6],
      ] },
    },
    fut: {
      bpm: 122, swing: 0.5,
      acordes: ['C', 'Am', 'F', 'G', 'C', 'Am', 'Dm7', 'G'],
      baixo: { inst: 'baixo', padrao: [[0, 0], [3, 0], [6, 2], [8, 0], [11, 0], [14, 2]] },
      comp: { inst: 'piano', passos: [2, 6, 10, 14], dur: 1 },
      bateria: { bumbo: [4, 12], palma: [4, 12], chocalho: [0, 2, 4, 6, 8, 10, 12, 14, 1, 5, 9, 13], agogo: [0, 3, 6, 8, 11] },
      melodia: { inst: 'lead', notas: [
        [0, 'G5', 2], [2, 'E5', 2], [4, 'G5', 2], [6, 'A5', 2], [8, 'G5', 4], [12, 'E5', 2], [14, 'C5', 2],
        [16, 'E5', 2], [18, 'C5', 2], [20, 'E5', 2], [22, 'G5', 2], [24, 'E5', 6],
        [32, 'F5', 2], [34, 'A5', 2], [36, 'C6', 3], [40, 'A5', 2], [42, 'F5', 2], [44, 'A5', 4],
        [48, 'G5', 2], [50, 'B5', 2], [52, 'D6', 3], [56, 'B5', 2], [58, 'G5', 2], [60, 'D5', 4],
        [64, 'C6', 2], [66, 'B5', 2], [68, 'A5', 2], [70, 'G5', 2], [72, 'E5', 4], [76, 'G5', 4],
        [80, 'A5', 2], [82, 'G5', 2], [84, 'E5', 2], [86, 'C5', 2], [88, 'E5', 6],
        [96, 'F5', 2], [98, 'E5', 2], [100, 'D5', 2], [102, 'F5', 2], [104, 'A5', 4], [108, 'G5', 4],
        [112, 'D5', 2], [114, 'E5', 2], [116, 'F5', 2], [118, 'G5', 2], [120, 'B5', 4], [124, 'D6', 4],
      ] },
    },
    kart: {
      bpm: 150, swing: 0.5,
      acordes: ['Em', 'C', 'G', 'D', 'Em', 'C', 'Am', 'B7'],
      baixo: { inst: 'baixoChip', padrao: [[0, 0], [2, 0], [4, 0], [6, 0], [8, 0], [10, 0], [12, 0], [14, 0]], oitavaAlterna: true },
      arpejo: { inst: 'arpejo', ordem: [0, 1, 2, 1] },
      bateria: { bumbo: [0, 4, 8, 12], caixa: [4, 12], chimbal: [2, 6, 10, 14] },
      melodia: { inst: 'lead', notas: [
        [0, 'B4', 2], [2, 'E5', 2], [4, 'G5', 2], [6, 'B5', 4], [10, 'A5', 2], [12, 'G5', 2], [14, 'F#5', 2],
        [16, 'E5', 4], [20, 'G5', 2], [22, 'E5', 2], [24, 'C5', 6], [30, 'D5', 2],
        [32, 'D5', 2], [34, 'G5', 2], [36, 'B5', 2], [38, 'D6', 4], [42, 'C6', 2], [44, 'B5', 2], [46, 'A5', 2],
        [48, 'F#5', 4], [52, 'A5', 2], [54, 'F#5', 2], [56, 'D5', 6], [62, 'F#5', 2],
        [64, 'G5', 2], [66, 'F#5', 2], [68, 'E5', 2], [70, 'B4', 2], [72, 'E5', 4], [76, 'G5', 4],
        [80, 'E5', 2], [82, 'G5', 2], [84, 'C6', 2], [86, 'B5', 2], [88, 'G5', 4], [92, 'E5', 4],
        [96, 'A5', 2], [98, 'C6', 2], [100, 'E6', 4], [104, 'D6', 2], [106, 'C6', 2], [108, 'A5', 4],
        [112, 'B5', 3], [115, 'A5', 1], [116, 'G5', 2], [118, 'F#5', 2], [120, 'D#5', 4], [124, 'B4', 4],
      ] },
    },
    truco: {
      bpm: 100, swing: 0.5,
      acordes: ['Am', 'E7', 'E7', 'Am', 'Dm', 'Am', 'E7', 'Am'],
      baixo: { inst: 'baixo', padrao: [[0, 0], [3, 2], [6, 0], [8, 0], [11, 2], [14, 1]] }, // ritmo de milonga 3-3-2
      violao: { inst: 'violao', passos: [0, 3, 6, 8, 11, 14] },
      bateria: { bumbo: [0, 8], aro: [6, 14] },
      melodia: { inst: 'gaita', notas: [
        [0, 'E5', 3], [3, 'C5', 3], [6, 'A4', 2], [8, 'B4', 3], [11, 'C5', 3], [14, 'D5', 2],
        [16, 'E5', 4], [20, 'D5', 2], [22, 'C5', 2], [24, 'B4', 6], [30, 'G#4', 2],
        [32, 'B4', 3], [35, 'D5', 3], [38, 'E5', 2], [40, 'G#5', 4], [44, 'F5', 2], [46, 'E5', 2],
        [48, 'C5', 3], [51, 'B4', 3], [54, 'A4', 2], [56, 'A4', 8],
        [64, 'F5', 3], [67, 'E5', 3], [70, 'D5', 2], [72, 'A5', 4], [76, 'F5', 4],
        [80, 'E5', 3], [83, 'C5', 3], [86, 'E5', 2], [88, 'A5', 6], [94, 'G5', 2],
        [96, 'F5', 2], [98, 'E5', 2], [100, 'D5', 2], [102, 'C5', 2], [104, 'B4', 4], [108, 'G#4', 4],
        [112, 'A4', 3], [115, 'C5', 3], [118, 'E5', 2], [120, 'A5', 8],
      ] },
    },
  };

  // ---------- Sequenciador ----------
  // Cada trilha é tocada uma vez só, em silêncio e bem mais rápido que o normal, e gravada na memória. Depois é só
  // repetir a gravação, que quase não dá trabalho para o computador (nem gasta a bateria do celular). Criar cada nota
  // na hora, a partida inteira, pesava mais que o próprio jogo.
  const gravadas = new Map(); // nome -> promessa da gravação
  function gravar(nome) {
    if (!gravadas.has(nome)) gravadas.set(nome, gravarAgora(nome).catch((e) => { gravadas.delete(nome); throw e; }));
    return gravadas.get(nome);
  }
  async function gravarAgora(nome) {
    const m = MUSICAS[nome], semi = 60 / m.bpm / 4, compasso = 16 * semi;
    const taxa = ctx.sampleRate, ciclo = Math.round(m.acordes.length * compasso * taxa);
    const volta = ctx.createBuffer(1, ciclo, taxa), som = volta.getChannelData(0);
    const Fora = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const seq = new Trilha(nome);
    ruido(); // (é criado no contexto de verdade)
    // Um compasso por vez (com todas as notas juntas o navegador se arrasta). O fim das notas que passam do compasso
    // cai no seguinte, e o do último cai no primeiro: assim a repetição não tem emenda.
    for (let c = 0; c < m.acordes.length; c++) {
      const fora = new Fora(1, Math.ceil((compasso + 2.5) * taxa), taxa);
      const deVerdade = [ctx, busTrilha];
      [ctx, busTrilha] = [fora, fora.destination]; // (até o "finally" é tudo na mesma hora: ninguém mais usa o ctx no meio)
      try {
        for (let p = 0, t = 0; p < 16; p++) {
          seq.tocarPasso(c * 16 + p, t, semi);
          t += semi * 2 * (p % 2 === 0 ? m.swing : 1 - m.swing);
        }
      } finally { [ctx, busTrilha] = deVerdade; }
      const pedaco = (await fora.startRendering()).getChannelData(0);
      const onde = Math.round(c * compasso * taxa);
      for (let i = 0; i < pedaco.length; i++) som[(onde + i) % ciclo] += pedaco[i];
    }
    return volta;
  }

  class Trilha {
    constructor(nome) {
      this.nome = nome;
      this.m = MUSICAS[nome];
      this.tocando = false;
    }
    async tocar() {
      if (this.tocando || !this.m) return;
      contexto();
      this.tocando = true;
      let volta = null;
      try { volta = await gravar(this.nome); } catch (e) { console.warn('Trilha: vou tocar nota por nota.', e); }
      if (!this.tocando) return; // fechou o jogo enquanto gravava
      if (volta) {
        this.fonte = ctx.createBufferSource();
        this.fonte.buffer = volta;
        this.fonte.loop = true;
        this.fonte.connect(busTrilha);
        this.fonte.start();
        return;
      }
      this.passo = 0;
      this.proximo = ctx.currentTime + 0.15;
      this.timer = setInterval(() => this.agendar(), 30);
    }
    parar() {
      clearInterval(this.timer);
      this.tocando = false;
      if (this.fonte) { try { this.fonte.stop(); this.fonte.disconnect(); } catch { /* ok */ } this.fonte = null; }
    }
    agendar() {
      const m = this.m;
      const total = m.acordes.length * 16;
      const semi = 60 / m.bpm / 4;
      while (this.proximo < ctx.currentTime + 0.15) {
        const p = this.passo % total;
        const t = this.proximo;
        try { this.tocarPasso(p, t, semi); } catch (e) { /* ignora nota com problema */ }
        // swing nas colcheias
        const par = p % 2 === 0;
        this.proximo += semi * 2 * (par ? m.swing : 1 - m.swing);
        this.passo++;
      }
    }
    tocarPasso(p, t, semi) {
      const m = this.m;
      const compasso = Math.floor(p / 16);
      const passo = p % 16;
      const ac = acorde(m.acordes[compasso], 3);
      if (m.baixo) {
        for (const [ps, idx] of m.baixo.padrao) {
          if (ps !== passo) continue;
          let midi = ac.notas[idx % ac.notas.length] - 12;
          if (m.baixo.oitavaAlterna && (passo / 2) % 2 === 1) midi += 12;
          inst[m.baixo.inst](midiF(midi), t, semi * 2, 1);
        }
      }
      if (m.comp && m.comp.passos.includes(passo)) {
        for (const n of acorde(m.acordes[compasso], 4).notas) inst[m.comp.inst](midiF(n), t, semi * m.comp.dur, 0.8);
      }
      if (m.violao && m.violao.passos.includes(passo)) {
        acorde(m.acordes[compasso], 3).notas.forEach((n, i) => inst.violao(midiF(n + (i === 0 ? 0 : 12)), t + i * 0.012, semi * 2, 0.9));
      }
      if (m.arpejo) {
        const notas = acorde(m.acordes[compasso], 4).notas;
        const idx = m.arpejo.ordem[passo % m.arpejo.ordem.length];
        inst.arpejo(midiF(notas[idx % notas.length] + 12), t, semi, 1);
      }
      if (m.bateria) {
        for (const [peca, passos] of Object.entries(m.bateria)) {
          if (!passos.includes(passo)) continue;
          if (peca === 'agogo') inst.agogo(t, 1, passo % 6 === 0);
          else inst[peca](t, 1);
        }
      }
      if (m.melodia) {
        for (const [ps, n, d] of m.melodia.notas) if (ps === p) inst[m.melodia.inst](nota(n), t, semi * d * 0.95, 1);
      }
    }
  }

  // ---------- Motor do kart ----------
  function criarMotor() {
    contexto();
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 50;
    const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 25;
    const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 400;
    const g = ctx.createGain(); g.gain.value = 0;
    const g2 = ctx.createGain(); g2.gain.value = 0.4;
    o.connect(fl); o2.connect(g2).connect(fl); fl.connect(g).connect(busEfeitos);
    o.start(); o2.start();
    return {
      velocidade(v, ligado) {
        const t = ctx.currentTime;
        const a = Math.min(1, Math.abs(v) / 45);
        o.frequency.setTargetAtTime(48 + a * 110, t, 0.08);
        o2.frequency.setTargetAtTime(24 + a * 55, t, 0.08);
        fl.frequency.setTargetAtTime(300 + a * 900, t, 0.1);
        g.gain.setTargetAtTime(ligado ? 0.035 + a * 0.05 : 0, t, 0.1);
      },
      parar() { try { g.gain.setTargetAtTime(0, ctx.currentTime, 0.05); o.stop(ctx.currentTime + 0.3); o2.stop(ctx.currentTime + 0.3); } catch { /* ok */ } },
    };
  }

  return {
    contexto, aplicarVolumes, efeitos, soundboard, Trilha, criarMotor, pumSintetizado,
    tocar(nome, ...args) { try { if (efeitos[nome]) efeitos[nome](...args); } catch (e) { /* sem som não quebra nada */ } },
    tocarSoundboard(nome) { try { if (soundboard[nome]) soundboard[nome].tocar(); } catch (e) { /* ok */ } },
    set surdo(v) { surdo = !!v; aplicarVolumes(); },
    get surdo() { return surdo; },
  };
})();

// Compatibilidade com o resto do código
function ctxAudio() { return Som.contexto(); }
function pumSintetizado(tipo, ctx, destino) { return Som.pumSintetizado(tipo, ctx, destino); }
