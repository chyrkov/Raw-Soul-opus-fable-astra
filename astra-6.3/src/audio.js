// ---------------------------------------------------------------------------
// Generated ambient soundtrack (Web Audio API, no audio files).
// A slow, cold drone: detuned oscillators through a breathing low-pass filter
// into a synthetic reverb, plus a bed of filtered "room air" noise.
// start() must be called from a user gesture (browser autoplay policy).
// ---------------------------------------------------------------------------

import { Score } from './score.js';

const STORE_KEY = 'rawsoul-muted';
const LEVEL = 0.5;

export class Ambient {
  constructor() {
    this.ctx = null;
    this.master = null;
    try { this.muted = localStorage.getItem(STORE_KEY) === '1'; } catch { this.muted = false; }
  }

  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const now = ctx.currentTime;

    const master = (this.master = ctx.createGain());
    master.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 5;
    limiter.ratio.value = 8;
    limiter.attack.value = .004;
    limiter.release.value = .19;
    master.connect(limiter).connect(ctx.destination);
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

    // --- rain: the same noise through its own filter; setRain() moves it indoors ---
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;
    rainSrc.playbackRate.value = 1.31;
    const rainLp = (this.rainLp = ctx.createBiquadFilter());
    rainLp.type = 'lowpass';
    rainLp.frequency.value = 6500;
    const rainHp = ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 500;
    const rainGain = (this.rainGain = ctx.createGain());
    rainGain.gain.value = 0.3;
    rainSrc.connect(rainHp).connect(rainLp).connect(rainGain).connect(master);
    rainSrc.start();
    this.score = new Score(ctx, master, reverb, noiseBuf);
  }

  /** Rain: full-band on the street, a dull patter on the skylight once indoors. */
  setRain(indoors) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.score.indoor = indoors;
    this.rainLp.frequency.setTargetAtTime(indoors ? 900 : 6500, t, 0.5);
    this.rainGain.gain.setTargetAtTime(indoors ? 0.11 : 0.3, t, 0.5);
  }

  /** Fluorescent-tube hum for the yellow room. `amount` 0…1 fades it in and out. */
  setHum(amount) {
    if (!this.ctx) return;
    if (!this.hum) {
      if (amount <= 0) return;
      const ctx = this.ctx;
      this.hum = ctx.createGain();
      this.hum.gain.value = 0;
      this.hum.connect(this.master);
      for (const [freq, level, type] of [[60, 0.5, 'sawtooth'], [120, 0.35, 'square'], [180, 0.12, 'sine']]) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = freq;
        const g = ctx.createGain();
        g.gain.value = level;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 900;
        osc.connect(g).connect(lp).connect(this.hum);
        osc.start();
      }
    }
    this.hum.gain.setTargetAtTime(amount * 0.22, this.ctx.currentTime, 0.4);
  }

  /** A chunky mechanical button click. */
  click() {
    this.start();
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.01;
    for (const [freq, at, level] of [[1900, 0, 0.35], [260, 0.012, 0.6]]) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, t + at);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.5, t + at + 0.05);
      const g = ctx.createGain();
      g.gain.setValueAtTime(level, t + at);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.07);
      osc.connect(g).connect(this.master);
      osc.start(t + at);
      osc.stop(t + at + 0.1);
    }
  }

  /**
   * Party beat for the yellow room (122 bpm: kick, clap, hats, bouncing bass).
   * `level` 0 stops it; anything above sets its volume.
   */
  setParty(level) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    this.score.music.gain.setTargetAtTime(level ? .03 : .74, ctx.currentTime, .35);
    if (!this.party) {
      if (level <= 0) return;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.master);
      const noise = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
      const nd = noise.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
      this.party = { gain, noise, next: 0, step: 0, bar: 0, active: false };
      setInterval(() => this.scheduleParty(), 50);
    }
    const p = this.party;
    if (level > 0 && !p.active) {
      p.next = p.origin = ctx.currentTime + 0.06;
      p.step = 0;
      p.bar = 0;
    }
    p.active = level > 0;
    p.gain.gain.setTargetAtTime(level * 1.5, ctx.currentTime, 0.15);
  }

  scheduleParty() {
    const p = this.party;
    if (!p.active) return;
    const ctx = this.ctx;
    const STEP = 60 / 122 / 4; // sixteenth note
    if(p.next < ctx.currentTime) {
      const index = Math.ceil((ctx.currentTime - p.origin) / STEP);
      p.bar = Math.floor(index / 16);
      p.step = index % 16;
      p.next = p.origin + index * STEP;
    }
    while (p.next < ctx.currentTime + 0.28) {
      this.partyStep(p.step, p.bar, p.next);
      p.next += STEP;
      if (++p.step === 16) {
        p.step = 0;
        p.bar++;
      }
    }
  }

  partyStep(step, bar, t) {
    const ctx = this.ctx;
    const out = this.party.gain;
    const tone = (type, f0, f1, dur, level, cutoff) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(level, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      let node = osc.connect(g);
      if (cutoff) {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = cutoff;
        node = node.connect(lp);
      }
      node.connect(out);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    };
    const hit = (type, freq, dur, level) => {
      const src = ctx.createBufferSource();
      src.buffer = this.party.noise;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(level, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(out);
      src.start(t);
      src.stop(t + dur + 0.02);
    };
    const beat = step % 4;
    if (beat === 0) tone('sine', 150, 45, 0.22, 0.9); // four-on-the-floor kick
    if (step === 4 || step === 12) hit('bandpass', 1600, 0.14, 0.4); // clap
    if (beat === 2) hit('highpass', 7000, 0.06, 0.22); // open hat on the off-beat
    else if (step % 2 === 1) hit('highpass', 9000, 0.025, 0.08);
    // octave-bouncing bass between the kicks
    const root = [55, 55, 43.65, 49][bar % 4];
    if (beat === 2) tone('sawtooth', root, root, 0.11, 0.3, 500);
    if (beat === 3) tone('sawtooth', root * 2, root * 2, 0.1, 0.24, 700);
    // a little stab on top, every other bar
    if (bar % 2 === 1 && (step === 3 || step === 6 || step === 11)) {
      for (const n of [root * 4, root * 4 * 1.2, root * 6]) tone('square', n, n, 0.12, 0.05, 1800);
    }
  }

  /** ~1 second of coins spilling: a burst of short, bright metallic pings. */
  coins() {
    this.start();
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    if (ctx.state === 'suspended') ctx.resume();
    const out = ctx.createGain();
    out.gain.value = 0.5;
    out.connect(this.master);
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
