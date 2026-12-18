// The pixel sea behind every screen: sky, a jetty with the booth on it, and
// water that gets darker and stranger the deeper the booth sinks.

import { sprite, size, BAYER, SKY, SEA, seaIdx } from './sprites.js';
import { MAX_DEPTH } from './sig.js';

const SPAN = 0.62; // world units from the top of the screen to the bottom
export const frac = (m) => Math.sqrt(Math.min(1, Math.max(0, m / MAX_DEPTH)));

export class Scene {
  constructor(canvas) {
    this.c = canvas;
    this.x = canvas.getContext('2d');
    this.mode = 'start';
    this.depth = 0;
    this.top = this.targetTop();
    this.bubbles = [];
    this.glow = 0;
    this.last = performance.now();
    this.creatures = this.makeCreatures();
    this.resize();
    addEventListener('resize', () => this.resize());
    const loop = () => { this.frame(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    // keep moving when rAF is throttled (hidden tab, headless capture)
    setInterval(() => { if (performance.now() - this.lastDraw > 120) this.frame(); }, 100);
  }

  resize() {
    const vw = innerWidth, vh = innerHeight;
    this.px = Math.max(3, Math.min(6, Math.round(vw / 120)));
    this.c.width = Math.ceil(vw / this.px);
    this.c.height = Math.ceil(vh / this.px);
    this.img = this.x.createImageData(this.c.width, this.c.height);
    this.frame();
  }

  targetTop() {
    if (this.mode === 'start') return -0.51 * SPAN; // surface height follows the start screen layout
    return Math.min(1.05 - SPAN, frac(this.depth) - 0.3 * SPAN);
  }
  setMode(m) { this.mode = m; }
  setDepth(m) { this.depth = m; }
  jump() { this.top = this.targetTop(); }
  // during a dive the sea keeps right up with the diver
  follow(on) { this.rate = on ? 9 : 1.8; }
  flash() { this.glow = 1; }
  bubble(n = 12, from = 0.5) {
    for (let i = 0; i < n; i++) {
      this.bubbles.push({ x: from + (Math.random() - 0.5) * 0.5, y: 0.7 + Math.random() * 0.35, v: 0.12 + Math.random() * 0.2, s: Math.random() < 0.3 ? 2 : 1, d: Math.random() * 6 });
    }
  }

  makeCreatures() {
    let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const out = [];
    for (const [w, n] of [[0.045, 5], [0.1, 4], [0.16, 6]]) {
      const xf = r(), sp = 0.012 + r() * 0.01, dir = r() < 0.5 ? 1 : -1;
      for (let i = 0; i < n; i++) out.push({ s: w < 0.12 ? 'fish' : 'fishB', w: w + (r() - 0.5) * 0.03, xf: xf + (r() - 0.5) * 0.12, sp, dir, bob: r() * 6 });
    }
    out.push({ s: 'turtle', w: 0.24, xf: 0.3, sp: 0.008, dir: 1, bob: 1 });
    for (let i = 0; i < 3; i++) out.push({ s: 'jelly', w: 0.33 + i * 0.05, xf: 0.15 + i * 0.33, sp: 0.002, dir: 1, bob: i * 2, jelly: true });
    out.push({ s: 'whale', w: 0.48, xf: 0.7, sp: 0.004, dir: -1, bob: 0 });
    out.push({ s: 'angler', w: 0.8, xf: 0.25, sp: 0.005, dir: 1, bob: 0, angler: true });
    this.specks = Array.from({ length: 46 }, () => ({ w: 0.55 + r() * 0.43, xf: r(), ph: r() * 6, c: r() < 0.6 ? '#7ff0ff' : '#ffe45c' }));
    this.weeds = Array.from({ length: 9 }, () => ({ xf: r(), h: 8 + Math.floor(r() * 12), ph: r() * 6 }));
    return out;
  }

  frame() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.lastDraw = now;
    const t = now / 1000;
    this.top += (this.targetTop() - this.top) * (1 - Math.exp(-dt * (this.rate || 1.8)));
    this.glow = Math.max(0, this.glow - dt * 0.9);
    const W = this.c.width, H = this.c.height, d = this.img.data;
    const wy = (w) => ((w - this.top) / SPAN) * H; // world -> screen row
    const yAt = (y) => this.top + (y / H) * SPAN; // screen row -> world

    // sky and water, dithered between palette steps, with light shafts near the top
    for (let y = 0; y < H; y++) {
      const w = yAt(y);
      let pal, f;
      if (w < 0) {
        pal = SKY;
        f = Math.max(0, Math.min(SKY.length - 1.001, (1 + w / 0.5) * (SKY.length - 1)));
      } else {
        pal = SEA;
        f = seaIdx(w);
      }
      for (let x = 0; x < W; x++) {
        let ff = f;
        if (w > 0 && w < 0.3) {
          const k = (x + y * 0.55 + t * 4) % 34;
          if (k < 6) ff = Math.max(0, ff - 0.9 * (1 - w / 0.3));
        }
        const i0 = Math.floor(ff), fr = ff - i0;
        const fraction = fr * 0.8 + (fr > BAYER[(y & 3) * 4 + (x & 3)] ? 0.2 : 0);
        const a = pal[i0], b = pal[i0 + 1];
        const o = (y * W + x) * 4;
        d[o] = a[0] + (b[0] - a[0]) * fraction;
        d[o + 1] = a[1] + (b[1] - a[1]) * fraction;
        d[o + 2] = a[2] + (b[2] - a[2]) * fraction;
        d[o + 3] = 255;
      }
    }
    this.x.putImageData(this.img, 0, 0);
    const x = this.x;
    x.imageSmoothingEnabled = false;
    const put = (name, xf, w, flip = false, k = 1) => {
      const s = size(name);
      const px = Math.round(xf * W - (s.w * k) / 2), py = Math.round(wy(w) - (s.h * k) / 2);
      if (py > H + 40 || py + s.h * k < -40) return;
      x.drawImage(sprite(name, k, flip), px, py);
    };

    // sky: sun, clouds, birds
    const sunY = wy(-0.38), sunX = Math.round(W * 0.8);
    if (sunY > -30) {
      for (let r = 14; r >= 9; r--) {
        x.fillStyle = r > 11 ? 'rgba(255,236,170,0.18)' : r > 9 ? 'rgba(255,226,140,0.35)' : '#ffe9a8';
        for (let yy = -r; yy <= r; yy++) {
          const half = Math.round(Math.sqrt(r * r - yy * yy));
          x.fillRect(sunX - half, Math.round(sunY) + yy, half * 2, 1);
        }
      }
      x.fillStyle = '#fff3c4';
      for (let yy = -8; yy <= 8; yy++) {
        const half = Math.round(Math.sqrt(64 - yy * yy));
        x.fillRect(sunX - half, Math.round(sunY) + yy, half * 2, 1);
      }
    }
    const drift = (sp, off) => ((((t * sp + off) % 1.4) + 1.4) % 1.4) - 0.2;
    put('cloudL', drift(0.006, 0.1), -0.44);
    put('cloudS', drift(0.009, 0.75), -0.36);
    put('cloudL', drift(0.004, 0.55), -0.27, true);
    put('cloudS', drift(0.007, 1.1), -0.15, true);
    put('bird', drift(0.02, 0.3), -0.33);
    put('bird', drift(0.02, 0.36), -0.31);

    // the jetty and the booth on it
    const hy = Math.round(wy(0));
    if (hy > -30 && hy < H + 30) {
      const compactStart = this.mode === 'start' && innerWidth < 980;
      const jx1 = Math.round(W * (compactStart ? 0.18 : 0.26));
      x.fillStyle = '#5b3a24';
      for (let px = 3; px < jx1; px += 9) x.fillRect(px, hy - 3, 2, 11);
      x.fillStyle = '#8a5a3c';
      x.fillRect(0, hy - 5, jx1, 2);
      x.fillStyle = '#a8704a';
      x.fillRect(0, hy - 6, jx1, 1);
      const bs = size('booth');
      x.drawImage(sprite('booth'), Math.round(jx1 * 0.53) - (bs.w >> 1), hy - 5 - bs.h);
      // surface sparkle
      x.fillStyle = '#e6f6ff';
      for (let px = 0; px < W; px++) {
        const s = Math.sin(px * 0.35 + t * 2.2) + Math.sin(px * 0.13 - t * 1.3);
        if (s > 1.1) x.fillRect(px, hy, 1, 1);
        else if (s < -1.5 && px > jx1) x.fillRect(px, hy + 2, 1, 1);
      }
    }

    // sea life
    for (const c of this.creatures) {
      let xf = c.xf + t * c.sp * c.dir;
      xf = ((xf % 1.4) + 1.4) % 1.4 - 0.2;
      const bob = Math.sin(t * (c.jelly ? 1.1 : 1.7) + c.bob) * (c.jelly ? 0.006 : 0.0025);
      put(c.s, xf, c.w + bob, c.s === 'whale' ? false : c.dir < 0);
      if (c.angler) {
        const s = size('angler');
        const lx = Math.round(xf * W - s.w / 2) + 1 + 1, ly = Math.round(wy(c.w + bob) - s.h / 2) + 1;
        const g = 0.22 + 0.15 * Math.sin(t * 3) + this.glow * 0.6;
        for (let r = 6 + this.glow * 10; r > 2; r -= 2) {
          x.fillStyle = `rgba(255,228,92,${(g * (1 - r / 22)).toFixed(3)})`;
          for (let yy = -r; yy <= r; yy += 1) {
            const half = Math.round(Math.sqrt(r * r - yy * yy));
            for (let xx = -half; xx <= half; xx++) if (((xx + yy) & 1) === 0) x.fillRect(lx + xx, ly + yy, 1, 1);
          }
        }
      }
    }
    for (const s of this.specks) {
      const y = Math.round(wy(s.w));
      if (y < 0 || y > H) continue;
      if (Math.sin(t * 2 + s.ph) > 0.2) {
        x.fillStyle = s.c;
        x.fillRect(Math.round(s.xf * W), y, 1, 1);
      }
    }

    // the sea floor
    const fy = Math.round(wy(1));
    if (fy < H + 4) {
      for (let px = 0; px < W; px++) {
        const bump = Math.round(Math.sin(px * 0.21) * 1.5 + Math.sin(px * 0.07 + 1) * 2.5);
        x.fillStyle = '#2a2140';
        x.fillRect(px, fy + bump, 1, H);
        x.fillStyle = '#3a2f58';
        x.fillRect(px, fy + bump, 1, 1);
        if ((px * 7) % 11 === 0) { x.fillStyle = '#4a3d6e'; x.fillRect(px, fy + bump + 3 + (px % 5), 1, 1); }
      }
      for (const wd of this.weeds) {
        const bx = Math.round(wd.xf * W);
        x.fillStyle = '#1f6b4f';
        for (let i = 0; i < wd.h; i++) x.fillRect(bx + Math.round(Math.sin(t * 1.4 + wd.ph + i * 0.35) * (i / 6)), fy - i, 1, 1);
      }
      const bs = size('booth');
      x.globalAlpha = 0.85;
      x.drawImage(sprite('booth'), Math.round(W * 0.7), fy - bs.h + 6);
      x.globalAlpha = 1;
    }

    // bubbles from the booth as it sinks (screen space)
    x.fillStyle = '#d9f3ff';
    this.bubbles = this.bubbles.filter((b) => (b.y -= b.v * dt) > -0.05);
    for (const b of this.bubbles) {
      const bx = Math.round((b.x + Math.sin(t * 3 + b.d) * 0.01) * W), by = Math.round(b.y * H);
      if (b.s === 2) {
        x.fillRect(bx, by - 1, 2, 1); x.fillRect(bx, by + 2, 2, 1);
        x.fillRect(bx - 1, by, 1, 2); x.fillRect(bx + 2, by, 1, 2);
      } else x.fillRect(bx, by, 1, 1);
    }
  }
}
