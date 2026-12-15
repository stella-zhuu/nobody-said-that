// Drawing the printed strip, the rubber stamps, and the doodle sample photos.

import { TIERS, metres } from './match.js';

export const FONT = {
  serif: '"Instrument Serif", Georgia, serif',
  hand: '"Caveat", "Bradley Hand", cursive',
  stamp: '"Special Elite", "Courier New", monospace',
  mono: '"IBM Plex Mono", ui-monospace, Menlo, monospace',
};

export const L = { W: 640, M: 36, RX: 74, PX: 104, PW: 500, PH: 400, HEAD: 214, PROMPT: 46, ANS: 76, GAP: 22, FOOT: 290 };
export const PHOTO_W = 1120, PHOTO_H = 896; // captured photos, 2x the printed size
export const stripHeight = (n = 4) => L.HEAD + n * (L.PROMPT + L.PH + L.ANS) + (n - 1) * L.GAP + L.FOOT;

const INK = '#2a2420', RED = '#c8372d', MUTED = '#8a7d6b';
const STAMP_INK = { everyone: '#b0473d', few: '#c8372d', rare: '#a3241c', almost: '#8e1d16', nothing: '#7c7368' };

// small seeded random so a strip renders the same every time
export function rng(seed) {
  let h = 2166136261 >>> 0;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
};

// ---------- photos ----------

// warm, slightly faded print look, or b&w. Pixel maths so it works where ctx.filter doesn't (older Safari).
export function grade(src, mode = 'warm') {
  const c = canvas(src.width, src.height);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(src, 0, 0);
  const img = x.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const con = mode === 'bw' ? 1.16 : 1.06;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], b = d[i + 2];
    if (mode === 'bw') {
      let l = 0.3 * r + 0.59 * g + 0.11 * b;
      l = (l - 128) * con + 132;
      r = l + 6; g = l + 2; b = l - 4; // a touch of warm paper in the greys
    } else {
      r = (r - 128) * con + 131 + 6;
      g = (g - 128) * con + 129 + 2;
      b = (b - 128) * con + 124 - 4;
      const l = 0.3 * r + 0.59 * g + 0.11 * b; // pull saturation down a hair
      r = l + (r - l) * 0.9; g = l + (g - l) * 0.9; b = l + (b - l) * 0.9;
    }
    d[i] = r; d[i + 1] = g; d[i + 2] = b; // clamped by Uint8ClampedArray
  }
  x.putImageData(img, 0, 0);
  return c;
}

// crop a 5:4 frame out of the live video, mirrored like the preview
export function snapFrame(video) {
  const vw = video.videoWidth || video.width, vh = video.videoHeight || video.height;
  const c = canvas(PHOTO_W, PHOTO_H);
  const x = c.getContext('2d');
  const ar = PHOTO_W / PHOTO_H;
  let sw = vw, sh = vh, sx = 0, sy = 0;
  if (vw / vh > ar) { sw = vh * ar; sx = (vw - sw) / 2; } else { sh = vw / ar; sy = (vh - sh) * 0.38; }
  x.translate(PHOTO_W, 0);
  x.scale(-1, 1);
  x.drawImage(video, sx, sy, sw, sh, 0, 0, PHOTO_W, PHOTO_H);
  return grade(c, 'warm');
}

// ---------- paper ----------

const patterns = new Map();
function grain(tone, seed = 'paper') {
  const key = tone + seed;
  if (patterns.has(key)) return patterns.get(key);
  const c = canvas(320, 320);
  const x = c.getContext('2d');
  const r = rng(seed);
  for (let i = 0; i < 5200; i++) {
    x.fillStyle = r() < 0.5 ? `rgba(70,50,30,${0.03 + r() * 0.05})` : `rgba(255,255,255,${0.05 + r() * 0.08})`;
    x.fillRect(r() * 320, r() * 320, 1 + r() * 1.4, 1 + r() * 1.4);
  }
  x.strokeStyle = 'rgba(120,90,60,0.05)';
  for (let i = 0; i < 26; i++) {
    x.beginPath();
    const px = r() * 320, py = r() * 320;
    x.moveTo(px, py);
    x.quadraticCurveTo(px + r() * 30 - 15, py + r() * 30 - 15, px + r() * 50 - 25, py + r() * 50 - 25);
    x.stroke();
  }
  patterns.set(key, c);
  return c;
}

function paper(x, w, h, edition, seed) {
  if (edition === 'trench') {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#3a4a66');
    g.addColorStop(0.25, '#2b3853');
    g.addColorStop(1, '#161d2e');
    x.fillStyle = g;
  } else if (edition === 'deep') {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#f4ecdd');
    g.addColorStop(0.12, '#eef0e6');
    g.addColorStop(0.6, '#cfdfe2');
    g.addColorStop(1, '#a9c3cc');
    x.fillStyle = g;
  } else {
    x.fillStyle = '#f4ecdd';
  }
  x.fillRect(0, 0, w, h);
  x.fillStyle = x.createPattern(grain('t', seed), 'repeat');
  x.fillRect(0, 0, w, h);
}

// ---------- hand drawn bits ----------

function wobblyLine(x, x0, y0, x1, y1, r, amp = 1.6) {
  x.beginPath();
  const n = 18;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const px = x0 + (x1 - x0) * t + (r() - 0.5) * amp;
    const py = y0 + (y1 - y0) * t + (r() - 0.5) * amp + Math.sin(t * 9 + r()) * amp * 0.4;
    i ? x.lineTo(px, py) : x.moveTo(px, py);
  }
  x.stroke();
}

export function scribbleOval(x, cx, cy, rx, ry, r, turns = 1.18) {
  x.beginPath();
  const n = 60;
  const start = -2.4 + r() * 0.4;
  for (let i = 0; i <= n; i++) {
    const t = start + (i / n) * Math.PI * 2 * turns;
    const wob = 1 + (r() - 0.5) * 0.035 + (i / n) * 0.06;
    const px = cx + Math.cos(t) * rx * wob;
    const py = cy + Math.sin(t) * ry * wob;
    i ? x.lineTo(px, py) : x.moveTo(px, py);
  }
  x.stroke();
}

export function star(x, cx, cy, s, r) {
  x.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI + r() * 0.2;
    x.moveTo(cx - Math.cos(a) * s, cy - Math.sin(a) * s);
    x.lineTo(cx + Math.cos(a) * s, cy + Math.sin(a) * s);
  }
  x.stroke();
}

// ---------- rubber stamps ----------

// returns a canvas at `scale` px per unit; its logical size is canvas.size
export function makeStamp(tier, sub = '', scale = 2, seed = tier + sub) {
  const t = TIERS[tier];
  const main = t.word.toUpperCase();
  const probe = canvas(10, 10).getContext('2d');
  probe.font = `28px ${FONT.stamp}`;
  const mw = probe.measureText(main).width + main.length * 1.4;
  probe.font = `17px ${FONT.stamp}`;
  const sw = sub ? probe.measureText(sub).width : 0;
  const w = Math.max(mw, sw) + 44, h = sub ? 84 : 58, pad = 10;
  const c = canvas((w + pad * 2) * scale, (h + pad * 2) * scale);
  c.size = { w: w + pad * 2, h: h + pad * 2 };
  const x = c.getContext('2d');
  x.scale(scale, scale);
  x.translate(pad, pad);
  const r = rng(seed);
  const round = (ix, iy, iw, ih, rad) => {
    x.beginPath();
    x.roundRect ? x.roundRect(ix, iy, iw, ih, rad) : x.rect(ix, iy, iw, ih);
  };
  if (t.gold) {
    const g = x.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#f6e3a6');
    g.addColorStop(0.35, '#c99a3e');
    g.addColorStop(0.55, '#fbefc4');
    g.addColorStop(0.8, '#b8862f');
    g.addColorStop(1, '#e9cd85');
    round(0, 0, w, h, 10);
    x.fillStyle = g;
    x.fill();
    x.lineWidth = 1.6;
    x.strokeStyle = 'rgba(90,60,15,0.75)';
    round(5, 5, w - 10, h - 10, 7);
    x.stroke();
    x.fillStyle = '#4a3110';
  } else {
    const ink = STAMP_INK[tier] || RED;
    x.strokeStyle = ink;
    x.fillStyle = ink;
    x.lineWidth = 3.4;
    round(1.5, 1.5, w - 3, h - 3, 10);
    x.stroke();
    x.lineWidth = 1.3;
    round(7, 7, w - 14, h - 14, 6);
    x.stroke();
  }
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = `28px ${FONT.stamp}`;
  if ('letterSpacing' in x) x.letterSpacing = '1.4px';
  x.fillText(main, w / 2, sub ? h / 2 - 12 : h / 2 + 1);
  if ('letterSpacing' in x) x.letterSpacing = '0px';
  if (sub) {
    x.font = `17px ${FONT.stamp}`;
    x.fillText(sub, w / 2, h / 2 + 20);
  }
  if (t.gold) {
    x.strokeStyle = '#fff8dc';
    x.lineWidth = 1.4;
    star(x, w - 14, 12, 6, r);
    star(x, 14, h - 12, 4.5, r);
  }
  // worn rubber: knock little holes out of the ink
  x.globalCompositeOperation = 'destination-out';
  const holes = (w * h) / (t.gold ? 140 : 60);
  for (let i = 0; i < holes; i++) {
    x.globalAlpha = 0.25 + r() * 0.75;
    x.beginPath();
    x.arc(r() * w, r() * h, 0.3 + r() * 1.3, 0, Math.PI * 2);
    x.fill();
  }
  // and one lighter patch, like uneven pressure
  x.globalAlpha = 0.28;
  const gx = r() * w, gy = r() * h;
  const lg = x.createRadialGradient(gx, gy, 2, gx, gy, w * 0.45);
  lg.addColorStop(0, 'rgba(0,0,0,1)');
  lg.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = lg;
  x.fillRect(0, 0, w, h);
  return c;
}

function stampOn(x, stamp, cx, cy, rot, alpha = 0.93) {
  x.save();
  x.translate(cx, cy);
  x.rotate(rot);
  x.globalAlpha = alpha;
  x.drawImage(stamp, -stamp.size.w / 2, -stamp.size.h / 2, stamp.size.w, stamp.size.h);
  x.restore();
}

// ---------- text helpers ----------

function wrap(x, text, maxW, maxLines) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (x.measureText(t).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = t;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const keep = lines.slice(0, maxLines);
    keep[maxLines - 1] = keep[maxLines - 1].replace(/\s*\S*$/, '') + '…';
    return keep;
  }
  return lines;
}

function fitFont(x, text, family, weight, start, min, maxW) {
  let s = start;
  for (; s > min; s -= 2) {
    x.font = `${weight} ${s}px ${family}`;
    if (x.measureText(text).width <= maxW) break;
  }
  x.font = `${weight} ${s}px ${family}`;
  let t = text;
  while (x.measureText(t).width > maxW && t.length > 3) t = t.slice(0, -2) + '…';
  return t;
}

export const fmtDate = (d = new Date()) =>
  `${d.getDate()} ${['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'][d.getMonth()]} ${d.getFullYear()}`;

// ---------- the strip ----------

// a hand-inked wave line across the paper
function wave(x, x0, x1, y, amp, r, len = 46) {
  x.beginPath();
  for (let px = x0, i = 0; px <= x1; px += 4, i++) {
    const py = y + Math.sin((px / len) * Math.PI * 2 + r() * 0.15) * amp + (r() - 0.5) * 0.8;
    i ? x.lineTo(px, py) : x.moveTo(px, py);
  }
  x.stroke();
}

export function fish(x, cx, cy, s, r, flip = false) {
  x.save();
  x.translate(cx, cy);
  if (flip) x.scale(-1, 1);
  x.beginPath();
  x.moveTo(-s, 0);
  x.quadraticCurveTo(-s * 0.2, -s * 0.62, s * 0.7, 0);
  x.quadraticCurveTo(-s * 0.2, s * 0.62, -s, 0);
  x.moveTo(s * 0.62, 0);
  x.lineTo(s * 1.15, -s * 0.42);
  x.lineTo(s * 1.08, s * 0.4);
  x.closePath();
  x.stroke();
  x.beginPath();
  x.arc(-s * 0.55, -s * 0.08, Math.max(1, s * 0.07), 0, Math.PI * 2);
  x.fill();
  x.restore();
}

function bubbles(x, cx, cy, r, n = 4) {
  for (let i = 0; i < n; i++) {
    x.beginPath();
    x.arc(cx + (r() - 0.5) * 14, cy - i * 15 - r() * 6, 2.2 + r() * 3.2, 0, Math.PI * 2);
    x.stroke();
  }
}

const EDITION_LABEL = { shallow: 'A PHOTO BOOTH THAT SINKS', deep: '~ DEEP WATER EDITION ~', trench: '★ TRENCH EDITION ★' };

// shots: the 4 deepest [{ prompt, raw, res, img }], v: verdict(), opts: { bw, no, date, scale }
export function renderStrip(shots, v, { bw = false, no = 1, date = new Date(), scale = 1.5, seed = 'strip', of = 7, label = '' } = {}) {
  const { W, M, RX, PX, PW, PH, HEAD, PROMPT, ANS, GAP, FOOT } = L;
  const H = stripHeight(shots.length);
  const c = canvas(W * scale, H * scale);
  const x = c.getContext('2d');
  x.scale(scale, scale);
  const r = rng(seed + no);
  const trench = v.edition === 'trench';
  const ink = trench ? '#f1e8d6' : INK;
  const muted = trench ? 'rgba(241,232,214,0.62)' : MUTED;
  const accent = trench ? '#ff8f7a' : RED;
  const line = trench ? 'rgba(241,232,214,0.55)' : 'rgba(42,36,32,0.45)';
  paper(x, W, H, v.edition, seed);
  x.lineCap = 'round';
  x.lineJoin = 'round';

  // header
  x.fillStyle = muted;
  x.font = `500 14px ${FONT.mono}`;
  x.textBaseline = 'alphabetic';
  x.textAlign = 'left';
  x.fillText(label || `dive no. ${String(no).padStart(3, '0')}`, M, 46);
  x.textAlign = 'right';
  x.fillText(fmtDate(date), W - M, 46);
  x.textAlign = 'center';
  x.fillStyle = ink;
  x.font = `italic 400 74px ${FONT.serif}`;
  const title = 'nobody said that';
  x.fillText(title, W / 2, 128);
  const tw = x.measureText(title).width;
  const nw = x.measureText('nobody').width;
  x.strokeStyle = accent;
  x.lineWidth = 2.6;
  scribbleOval(x, W / 2 - tw / 2 + nw / 2, 106, nw / 2 + 9, 33, r);
  x.fillStyle = muted;
  x.font = `500 12px ${FONT.mono}`;
  if ('letterSpacing' in x) x.letterSpacing = '2px';
  x.fillText(EDITION_LABEL[v.edition] || EDITION_LABEL.shallow, W / 2, 168);
  if ('letterSpacing' in x) x.letterSpacing = '0px';

  // the surface
  const sy = HEAD - 22;
  x.strokeStyle = line;
  x.lineWidth = 1.8;
  wave(x, M - 6, W - M + 6, sy, 3.2, r);
  x.lineWidth = 1.1;
  wave(x, M + 30, W - M - 30, sy + 9, 2, r, 34);

  // the depth line down the side
  const fy = H - FOOT;
  x.strokeStyle = line;
  x.lineWidth = 1.5;
  wobblyLine(x, RX, sy + 4, RX, fy + 4, r, 1.4);
  x.lineWidth = 1;
  for (let y = sy + 26; y < fy; y += 26) {
    const long = Math.round((y - sy) / 26) % 5 === 0;
    x.beginPath();
    x.moveTo(RX - (long ? 9 : 5), y);
    x.lineTo(RX, y + (r() - 0.5));
    x.stroke();
  }
  x.fillStyle = muted;
  x.font = `500 11px ${FONT.mono}`;
  x.textAlign = 'right';
  x.fillText('0 m', RX - 6, sy + 18);
  x.fillStyle = line;
  x.strokeStyle = line;
  fish(x, RX - 18, fy - 120, 9, r);
  bubbles(x, RX - 16, fy - 160, r, 3);

  // cells
  shots.forEach((s, i) => {
    const y0 = HEAD + i * (PROMPT + PH + ANS + GAP);
    const res = s.res;
    x.textAlign = 'left';
    x.font = `500 14px ${FONT.mono}`;
    const lines = wrap(x, s.prompt, PW - 10, 2);
    x.fillStyle = muted;
    lines.forEach((ln, j) => x.fillText(ln, PX, y0 + (lines.length > 1 ? 14 : 32) + j * 19));

    const py = y0 + PROMPT;
    const photo = bw ? grade(s.img, 'bw') : s.img;
    x.save();
    x.shadowColor = trench ? 'rgba(0,0,0,0.45)' : 'rgba(40,25,10,0.18)';
    x.shadowBlur = 7;
    x.shadowOffsetY = 2;
    x.drawImage(photo, PX, py, PW, PH);
    x.restore();
    x.strokeStyle = trench ? 'rgba(255,255,255,0.25)' : 'rgba(30,20,10,0.22)';
    x.lineWidth = 1;
    x.strokeRect(PX + 0.5, py + 0.5, PW - 1, PH - 1);

    // depth marker on the side line
    const my = py + PH / 2;
    x.strokeStyle = accent;
    x.lineWidth = 2.2;
    x.beginPath();
    x.moveTo(RX - 12, my);
    x.lineTo(RX + 12, my + (r() - 0.5) * 2);
    x.stroke();
    x.save();
    x.translate(RX - 16, my);
    x.rotate(-Math.PI / 2);
    x.textAlign = 'center';
    x.fillStyle = accent;
    x.font = `500 13px ${FONT.mono}`;
    x.fillText(metres(res.depth), 0, 0);
    x.restore();

    const st = makeStamp(res.tier, res.note, 2, s.prompt + res.tier);
    stampOn(x, st, PX + PW - st.size.w / 2 + 8, py + PH - 38, -0.09 + (r() - 0.5) * 0.1);

    const ay = py + PH + 54;
    x.textAlign = 'left';
    x.fillStyle = res.tier === 'nothing' ? muted : ink;
    const txt = res.tier === 'nothing' ? '. . .' : s.raw;
    x.fillText(fitFont(x, txt, FONT.hand, 600, 50, 28, PW - 120), PX + 2, ay);
    x.textAlign = 'right';
    x.fillStyle = muted;
    x.font = `500 14px ${FONT.mono}`;
    x.fillText(`−${metres(res.depth)}`, W - M, ay - 6);
  });

  // footer: how deep you got
  x.strokeStyle = line;
  x.lineWidth = 1.4;
  wave(x, PX, W - M, fy + 20, 2.4, r, 40);
  x.textAlign = 'center';
  const cx = (PX + W - M) / 2;
  x.fillStyle = muted;
  x.font = `500 13px ${FONT.mono}`;
  if ('letterSpacing' in x) x.letterSpacing = '2px';
  x.fillText(`YOU REACHED · ${shots.length} DEEPEST OF ${of}`, cx, fy + 62);
  if ('letterSpacing' in x) x.letterSpacing = '0px';
  x.fillStyle = accent;
  x.font = `700 86px ${FONT.hand}`;
  const dv = metres(v.depth);
  x.fillText(dv, cx, fy + 140);
  const dw = x.measureText(dv).width;
  x.strokeStyle = accent;
  x.lineWidth = 2;
  star(x, cx - dw / 2 - 26, fy + 104, 10, r);
  star(x, cx + dw / 2 + 24, fy + 92, 7, r);
  x.fillStyle = ink;
  x.font = `italic 400 36px ${FONT.serif}`;
  x.fillText(v.title, cx, fy + 188);
  x.fillStyle = muted;
  x.font = `500 22px ${FONT.hand}`;
  x.fillText(fitFont(x, v.sub, FONT.hand, 500, 22, 16, W - PX - M), cx, fy + 222);
  x.strokeStyle = line;
  x.fillStyle = line;
  x.lineWidth = 1.4;
  fish(x, W - M - 30, fy + 250, 11, r, true);
  if (trench) {
    // a few glowing specks, like things that live down there
    for (let i = 0; i < 26; i++) {
      x.fillStyle = `rgba(255,240,200,${0.25 + r() * 0.5})`;
      x.beginPath();
      x.arc(M + r() * (W - 2 * M), HEAD + r() * (H - HEAD - 40), 0.8 + r() * 1.6, 0, Math.PI * 2);
      x.fill();
    }
  }
  return c;
}

// ---------- doodle sample photos for the start screen ----------

export function doodlePhoto(seed, mood = 0) {
  const c = canvas(PHOTO_W / 2, PHOTO_H / 2);
  const x = c.getContext('2d');
  const w = c.width, h = c.height;
  const r = rng('doodle' + seed);
  const g = x.createLinearGradient(0, 0, 0, h);
  const tones = [['#e9dcc6', '#d6c0a0'], ['#dfe3dc', '#c4cbbf'], ['#efd9d2', '#d9b8ad'], ['#e4dccd', '#cbbd9f']][seed % 4];
  g.addColorStop(0, tones[0]);
  g.addColorStop(1, tones[1]);
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  x.fillStyle = x.createPattern(grain('d', 'doodle'), 'repeat');
  x.fillRect(0, 0, w, h);
  x.strokeStyle = '#2a2420';
  x.lineWidth = 3.2;
  x.lineCap = 'round';
  x.lineJoin = 'round';
  const cx = w * (0.44 + r() * 0.12), cy = h * 0.5;
  // shoulders
  x.beginPath();
  x.moveTo(cx - 150, h + 4);
  x.quadraticCurveTo(cx - 140, h * 0.78, cx - 40, h * 0.76);
  x.moveTo(cx + 40, h * 0.76);
  x.quadraticCurveTo(cx + 140, h * 0.78, cx + 150, h + 4);
  x.stroke();
  // head
  scribbleOval(x, cx, cy - 10, 62, 76, r, 1.04);
  // hair
  x.beginPath();
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * (1.05 + i * 0.11);
    x.moveTo(cx + Math.cos(a) * 60, cy - 10 + Math.sin(a) * 74);
    x.quadraticCurveTo(cx + Math.cos(a) * 84, cy - 10 + Math.sin(a) * 92, cx + Math.cos(a + 0.2) * 70, cy + 20 + Math.sin(a) * 40);
  }
  x.stroke();
  // eyes + mouth by mood
  x.fillStyle = '#2a2420';
  const ey = cy - 14;
  if (mood === 2) {
    x.beginPath(); x.arc(cx - 22, ey, 8, Math.PI * 1.1, Math.PI * 1.9); x.stroke();
    x.beginPath(); x.arc(cx + 22, ey, 8, Math.PI * 1.1, Math.PI * 1.9); x.stroke();
  } else {
    x.beginPath(); x.arc(cx - 22, ey, 4.5, 0, Math.PI * 2); x.arc(cx + 22, ey, 4.5, 0, Math.PI * 2); x.fill();
  }
  x.beginPath();
  if (mood === 0) x.arc(cx, cy + 16, 22, 0.15 * Math.PI, 0.85 * Math.PI);
  else if (mood === 1) { x.ellipse(cx, cy + 26, 11, 15, 0, 0, Math.PI * 2); }
  else if (mood === 2) { x.moveTo(cx - 24, cy + 18); x.quadraticCurveTo(cx, cy + 46, cx + 24, cy + 18); x.closePath(); }
  else { x.moveTo(cx - 18, cy + 26); x.lineTo(cx + 18, cy + 22); }
  x.stroke();
  // a red prop
  x.strokeStyle = '#c8372d';
  x.lineWidth = 3.4;
  if (mood === 0) { // sunglasses
    scribbleOval(x, cx - 24, ey, 20, 14, r, 1.05); scribbleOval(x, cx + 24, ey, 20, 14, r, 1.05);
    x.beginPath(); x.moveTo(cx - 5, ey); x.lineTo(cx + 5, ey); x.stroke();
  } else if (mood === 1) { // party hat
    x.beginPath(); x.moveTo(cx - 34, cy - 80); x.lineTo(cx + 6, cy - 168); x.lineTo(cx + 40, cy - 76); x.stroke();
    star(x, cx + 6, cy - 176, 10, r);
  } else if (mood === 2) { // peace hand
    const hx = cx + 120, hy = cy + 30;
    x.beginPath();
    x.moveTo(hx - 18, hy + 60); x.lineTo(hx - 20, hy + 10); x.lineTo(hx - 30, hy - 40);
    x.moveTo(hx - 10, hy + 10); x.lineTo(hx + 2, hy - 44);
    x.moveTo(hx - 20, hy + 10); x.quadraticCurveTo(hx + 18, hy + 6, hx + 16, hy + 40); x.lineTo(hx + 10, hy + 60);
    x.stroke();
  } else { // moustache on a stick
    x.beginPath();
    x.moveTo(cx - 30, cy + 10); x.quadraticCurveTo(cx - 14, cy - 2, cx, cy + 8); x.quadraticCurveTo(cx + 14, cy - 2, cx + 30, cy + 10);
    x.moveTo(cx + 26, cy + 12); x.lineTo(cx + 90, cy + 120);
    x.stroke();
  }
  return c;
}
