// Little synthesised booth sounds. No samples, no music.

export class Sound {
  constructor() {
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = AC ? new AC() : null;
    this.on = true;
    if (this.ctx) {
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.7;
      this.out.connect(this.ctx.destination);
    }
  }
  resume() { this.ctx?.state === 'suspended' && this.ctx.resume(); }
  get ok() { return this.on && this.ctx; }

  noise(dur) {
    const n = Math.ceil(this.ctx.sampleRate * dur);
    const b = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    return s;
  }
  env(node, t, a, peak, d) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    node.connect(g);
    g.connect(this.out);
    return g;
  }

  // countdown beep, higher on the last one
  beep(last = false) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = last ? 1320 : 880;
    this.env(o, t, 0.005, 0.22, last ? 0.32 : 0.16);
    o.start(t);
    o.stop(t + 0.5);
  }
  tick() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const s = this.noise(0.03);
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 3000;
    s.connect(f);
    this.env(f, t, 0.001, 0.12, 0.025);
    s.start(t);
  }
  // rubber stamp: a low thump and a papery slap
  stamp() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.14);
    this.env(o, t, 0.003, 0.9, 0.16);
    o.start(t);
    o.stop(t + 0.25);
    const s = this.noise(0.12);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1400;
    f.Q.value = 0.8;
    s.connect(f);
    this.env(f, t, 0.002, 0.5, 0.08);
    s.start(t);
  }
  // shutter: two clicks
  shutter() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    for (const [dt, pk] of [[0, 0.6], [0.075, 0.35]]) {
      const s = this.noise(0.05);
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 2600;
      s.connect(f);
      this.env(f, t + dt, 0.001, pk, 0.04);
      s.start(t + dt);
    }
  }
  // a little bell run for "nobody said that"
  sparkle() {
    if (!this.ok) return;
    const t = this.ctx.currentTime + 0.08;
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => {
      const o = this.ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      this.env(o, t + i * 0.07, 0.004, 0.16, 0.5);
      o.start(t + i * 0.07);
      o.stop(t + i * 0.07 + 0.6);
    });
  }
  // a sad little honk for "everyone said that"
  womp() {
    if (!this.ok) return;
    const t = this.ctx.currentTime + 0.12;
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.45);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 700;
    o.connect(f);
    this.env(f, t, 0.02, 0.12, 0.45);
    o.start(t);
    o.stop(t + 0.6);
  }
  // bubbles going up as the booth sinks: more and lower for deeper drops
  bubbles(k = 0.5) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const n = 3 + Math.round(k * 6);
    for (let i = 0; i < n; i++) {
      const at = t + 0.05 + i * (0.07 + Math.random() * 0.05);
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      const f0 = 280 + Math.random() * 260 - k * 120;
      o.frequency.setValueAtTime(f0, at);
      o.frequency.exponentialRampToValueAtTime(f0 * 2.4, at + 0.07);
      this.env(o, at, 0.004, 0.09, 0.07);
      o.start(at);
      o.stop(at + 0.12);
    }
  }
  // the pose booth's dive: a falling whistle, longer and lower the deeper it goes
  dive(k = 0.5) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const dur = 0.5 + k * 1.6;
    const o = this.ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(880, t);
    o.frequency.exponentialRampToValueAtTime(90 + (1 - k) * 200, t + dur);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1400;
    o.connect(f);
    this.env(f, t, 0.02, 0.07, dur);
    o.start(t);
    o.stop(t + dur + 0.1);
    this.bubbles(k);
  }
  // the print motor
  printer(dur = 2.4) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const s = this.noise(dur);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 520;
    f.Q.value = 2.5;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 22;
    const lg = this.ctx.createGain();
    lg.gain.value = 0.08;
    lfo.connect(lg);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.12);
    g.gain.setValueAtTime(0.32, t + dur - 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lg.connect(g.gain);
    s.connect(f);
    f.connect(g);
    g.connect(this.out);
    s.start(t);
    lfo.start(t);
    lfo.stop(t + dur);
  }
}
