/** Fully synthesized Web Audio ambience and effects. Silent until started. */
export class AudioSys {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private windGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private humGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private started = false;
  muted = false;

  start() {
    if (this.started) return;
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);

    // wind noise loop
    const windBuf = this.makeNoise(3);
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = windBuf;
    windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.frequency.value = 320;
    this.windFilter.Q.value = 0.6;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
    windSrc.start();

    // rain noise (pink-ish via lowpassed white)
    const rainBuf = this.makeNoise(2);
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = rainBuf;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = "lowpass";
    rainFilter.frequency.value = 1400;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter).connect(this.rainGain).connect(this.master);
    rainSrc.start();

    // machine hum
    const humOsc = this.ctx.createOscillator();
    humOsc.type = "sawtooth";
    humOsc.frequency.value = 36;
    const humFilter = this.ctx.createBiquadFilter();
    humFilter.type = "lowpass";
    humFilter.frequency.value = 140;
    this.humGain = this.ctx.createGain();
    this.humGain.gain.value = 0;
    humOsc.connect(humFilter).connect(this.humGain).connect(this.master);
    humOsc.start();

    this.started = true;
  }

  private makeNoise(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 3.5;
    }
    return buf;
  }

  update(heat: number, shear: number, storm: number, precip: number) {
    if (!this.started || !this.ctx || this.muted) {
      if (this.master) this.master.gain.value = 0;
      return;
    }
    this.master!.gain.value = 0.5;
    const wind = 1 + shear * 3 + storm * 4;
    this.windFilter!.frequency.value = 280 + wind * 420;
    this.windGain!.gain.value = 0.05 + wind * 0.022;
    this.rainGain!.gain.value = precip * 0.32;
    const hum = 0.014 + heat * 0.045 + precip * 0.02;
    this.humGain!.gain.value = hum;
  }

  thunder(intensity: number) {
    if (!this.started || !this.ctx || this.muted) return;
    const ctx = this.ctx!;
    const dur = 1.4 + intensity * 3.5;
    const buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      const t = i / ctx.sampleRate;
      const decay = Math.exp(-t * 1.8);
      d[i] = (Math.random() * 2 - 1) * decay * (0.25 + 0.75 * Math.min(1, t / 0.25));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(180, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(60, ctx.currentTime + dur);
    const g = ctx.createGain();
    g.gain.value = 0.5 + intensity * 0.4;
    src.connect(filter).connect(g).connect(this.master!);
    src.start();
  }

  creak(intensity: number) {
    if (!this.started || !this.ctx || this.muted) return;
    const ctx = this.ctx!;
    const dur = 0.35;
    const buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.sin((i / ctx.sampleRate) * 60) * 0.4;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.02 + intensity * 0.05;
    src.connect(g).connect(this.master!);
    src.start();
  }

  bell() {
    if (!this.started || !this.ctx || this.muted) return;
    const ctx = this.ctx!;
    [523.25, 659.25, 783.99].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = f;
      const g = ctx.createGain();
      const start = ctx.currentTime + idx * 0.12;
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(0.12, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 2.2);
      osc.connect(g).connect(this.master!);
      osc.start(start);
      osc.stop(start + 2.4);
    });
  }

  dispose() {
    if (this.ctx) void this.ctx.close();
    this.ctx = null;
    this.started = false;
  }
}
