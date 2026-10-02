// ---------------------------------------------------------------------------
// Generated ambient soundtrack (Web Audio API, no audio files).
// A slow, cold drone: detuned oscillators through a breathing low-pass filter
// into a synthetic reverb, plus a bed of filtered "room air" noise.
// start() must be called from a user gesture (browser autoplay policy).
// ---------------------------------------------------------------------------

const STORE_KEY = 'rawsoul-muted';
const LEVEL = 0.5;

export class Ambient {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = localStorage.getItem(STORE_KEY) === '1';
  }

  start() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const now = ctx.currentTime;

    const master = (this.master = ctx.createGain());
    master.gain.value = 0;
    master.connect(ctx.destination);
    master.gain.linearRampToValueAtTime(this.muted ? 0 : LEVEL, now + 4);

    // --- reverb: impulse response made from decaying noise ---
    const reverb = ctx.createConvolver();
    const irLen = ctx.sampleRate * 4;
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < irLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 2.6);
    }
    reverb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.7;
    reverb.connect(wet).connect(master);

    // --- pad: A minor 9 voicing, each voice two detuned oscillators ---
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.8;
    const dry = ctx.createGain();
    dry.gain.value = 0.35;
    filter.connect(dry).connect(master);
    filter.connect(reverb);

    // the filter slowly opens and closes
    const sweep = ctx.createOscillator();
    sweep.frequency.value = 0.035;
    const sweepDepth = ctx.createGain();
    sweepDepth.gain.value = 300;
    sweep.connect(sweepDepth).connect(filter.frequency);
    sweep.start();

    const notes = [55, 82.41, 110, 164.81, 196, 246.94, 329.63]; // A1 E2 A2 E3 G3 B3 E4
    notes.forEach((freq, i) => {
      const voice = ctx.createGain();
      voice.gain.value = 0.05;
      voice.connect(filter);
      // each voice swells on its own slow cycle, so the chord keeps shifting
      const swell = ctx.createOscillator();
      swell.frequency.value = 0.03 + i * 0.011;
      const swellDepth = ctx.createGain();
      swellDepth.gain.value = 0.04;
      swell.connect(swellDepth).connect(voice.gain);
      swell.start(now + i * 0.7);
      for (const detune of [-7, 7]) {
        const osc = ctx.createOscillator();
        osc.type = i < 3 ? 'sawtooth' : 'triangle';
        osc.frequency.value = freq;
        osc.detune.value = detune;
        osc.connect(voice);
        osc.start();
      }
    });

    // --- room air: looping band-passed noise ---
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 380;
    band.Q.value = 0.5;
    const air = ctx.createGain();
    air.gain.value = 0.035;
    noise.connect(band).connect(air).connect(master);
    noise.start();
  }

  /** ~1 second of coins spilling: a burst of short, bright metallic pings. */
  coins() {
    this.start();
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    if (ctx.state === 'suspended') ctx.resume();
    const out = ctx.createGain();
    out.gain.value = 0.5;
    out.connect(ctx.destination);
    const t0 = ctx.currentTime + 0.02;
    for (let i = 0; i < 22; i++) {
      // dense at first, thinning out as the last coins settle
      const t = t0 + Math.pow(Math.random(), 1.6) * 0.85;
      const base = 2400 + Math.random() * 3200;
      for (const [ratio, level] of [[1, 0.16], [1.48, 0.1], [2.71, 0.05]]) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base * ratio, t);
        osc.frequency.exponentialRampToValueAtTime(base * ratio * 0.985, t + 0.12);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(level * (0.5 + Math.random() * 0.5), t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09 + Math.random() * 0.1);
        osc.connect(g).connect(out);
        osc.start(t);
        osc.stop(t + 0.25);
      }
    }
  }

  setMuted(muted) {
    this.muted = muted;
    try {
      localStorage.setItem(STORE_KEY, muted ? '1' : '0');
    } catch {
      /* ignore */
    }
    if (!this.ctx) return;
    if (!muted && this.ctx.state === 'suspended') this.ctx.resume();
    const g = this.master.gain;
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setTargetAtTime(muted ? 0 : LEVEL, this.ctx.currentTime, 0.25);
  }

  toggle() {
    this.setMuted(!this.muted);
    return this.muted;
  }
}
