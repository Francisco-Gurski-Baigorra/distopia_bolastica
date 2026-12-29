// Anti-ruído do microfone: roda dentro do motor de áudio do navegador (AudioWorklet), só no computador de quem
// fala. Usa o RNNoise, uma rede neural pequena que aprendeu a separar voz de barulho (vendor/rnnoise.wasm).
class AntiRuido extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    let memoria;
    const motor = new WebAssembly.Instance(processorOptions.modulo, {
      env: {
        __assert_fail() { throw new Error('falha no anti-ruído'); },
        emscripten_resize_heap(precisa) {
          const falta = precisa - memoria.buffer.byteLength;
          try { if (falta > 0) memoria.grow(Math.ceil(falta / 65536)); return 1; } catch { return 0; }
        },
      },
      wasi_snapshot_preview1: { fd_write: () => 0 },
    }).exports;
    memoria = motor.memory;
    motor.__wasm_call_ctors();
    this.motor = motor;
    this.tamanho = motor.rnnoise_get_frame_size(); // ele trabalha de 480 em 480 amostras (10 ms)
    this.estado = motor.rnnoise_create(0);
    const bytes = this.tamanho * 4;
    this.entra = motor.malloc(bytes);
    this.sai = motor.malloc(bytes);
    if (!this.estado || !this.entra || !this.sai) throw new Error('sem memória para o anti-ruído');
    this.somEntra = new Float32Array(memoria.buffer, this.entra, this.tamanho);
    this.somSai = new Float32Array(memoria.buffer, this.sai, this.tamanho);
    this.n = 0;
    this.vivo = true;
    this.port.onmessage = () => { this.vivo = false; };
  }

  process([entrada], [saida]) {
    const x = entrada[0], y = saida[0];
    // entrega o quadro limpo de 10 ms atrás enquanto junta o próximo
    for (let i = 0; i < y.length; i++) {
      y[i] = this.somSai[this.n] / 32768;
      this.somEntra[this.n] = x ? x[i] * 32768 : 0;
      if (++this.n === this.tamanho) {
        this.n = 0;
        this.motor.rnnoise_process_frame(this.estado, this.sai, this.entra);
      }
    }
    return this.vivo;
  }
}
registerProcessor('anti-ruido', AntiRuido);
