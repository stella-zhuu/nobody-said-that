// The printed strip: a pixel sky up top, then each pose sinking into darker
// water, then the deepest point you reached, with the anglerfish lighting it.

import { sprite, size, BAYER, SKY, SEA, seaIdx } from './sprites.js';
import { POSE_TIERS, metres, rng } from './sig.js';
import { frac } from './scene.js';
import { grade } from '../strip.js';

export const PHOTO = 880; // captured photos: square, 2x the printed size
const L = { W: 600, M: 80, HEAD: 200, PROMPT: 42, PH: 440, BAR: 78, GAP: 22, FOOT: 280 };
const NAVY = '#12243f', NAVY2 = '#0b1830', CREAM = '#fff6e3', CORAL = '#ff7a59', SUN = '#ffe45c';
export const FONTS = { px: '"Silkscreen", "Courier New", monospace', body: '"Pixelify Sans", "Trebuchet MS", sans-serif' };
export const stripHeight = (n) => L.HEAD + n * (L.PROMPT + L.PH + L.BAR) + (n - 1) * L.GAP + L.FOOT;

const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
};

// a square out of the live video, mirrored like the preview
export function snapSquare(video) {
  const vw = video.videoWidth || video.width, vh = video.videoHeight || video.height;
  const c = canvas(PHOTO, PHOTO);
  const x = c.getContext('2d');
  const s = Math.min(vw, vh);
  const sx = (vw - s) / 2, sy = (vh - s) * 0.38;
  x.translate(PHOTO, 0);
  x.scale(-1, 1);
  x.drawImage(video, sx, sy, s, s, 0, 0, PHOTO, PHOTO);
  return grade(c, 'warm');
}

// chunky outlined pixel text: navy outline, a coral drop, a navy base
function bigText(x, text, cx, y, sizePx, fill = CREAM, drop = CORAL) {
  x.font = `700 ${sizePx}px ${FONTS.px}`;
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  const o = Math.max(2, Math.round(sizePx / 16));
  x.fillStyle = NAVY;
  for (const dx of [-o, 0, o]) x.fillText(text, cx + dx, y + o * 4);
  x.fillStyle = drop;
  for (const dx of [-o, 0, o]) for (const dy of [o * 2, o * 3]) x.fillText(text, cx + dx, y + dy);
  x.fillStyle = NAVY;
  for (const dx of [-o, 0, o]) for (const dy of [-o, 0, o]) x.fillText(text, cx + dx, y + dy);
  x.fillStyle = fill;
  x.fillText(text, cx, y);
}

function fitFont(x, text, weight, family, size, maxW) {
  let s = size;
  do {
    x.font = `${weight} ${s}px ${family}`;
    if (x.measureText(text).width <= maxW) break;
    s -= 1;
  } while (s > 10);
  return s;
}

function shadowText(x, text, px, py, font, fill, align = 'left') {
  x.font = font;
  x.textAlign = align;
  x.fillStyle = NAVY2;
  x.fillText(text, px, py + 2);
  x.fillStyle = fill;
  x.fillText(text, px, py);
}

function pixelDisc(x, cx, cy, r, colour, k = 3) {
  x.fillStyle = colour;
  for (let yy = -r; yy <= r; yy++) {
    const half = Math.round(Math.sqrt(r * r - yy * yy));
    x.fillRect(cx - half * k, cy + yy * k, half * 2 * k, k);
  }
}

function sparkle(x, cx, cy, k, colour = SUN) {
  x.fillStyle = colour;
  x.fillRect(cx - k / 2, cy - k * 2.5, k, k * 5);
  x.fillRect(cx - k * 2.5, cy - k / 2, k * 5, k);
  x.fillStyle = '#fff';
  x.fillRect(cx - k / 2, cy - k / 2, k, k);
}

// shots: [{prompt, img, res}], v: poseVerdict(...)
export function renderPoseStrip(shots, v, { no = 1, date = new Date(), scale = 1.5, label = '', seed = 'strip' } = {}) {
  const n = shots.length;
  const H = stripHeight(n);
  const c = canvas(L.W * scale, H * scale);
  const x = c.getContext('2d');
  x.scale(scale, scale);
  const r = rng(seed);
  const gold = v.edition === 'oneofone';
  const frameY = (i) => L.HEAD + i * (L.PROMPT + L.PH + L.BAR + L.GAP);

  // ---- the water: each pose a little deeper than the last (6-unit pixels, dithered)
  const B = 6;
  const cols = Math.ceil(L.W / B), rows = Math.ceil(H / B);
  const bg = canvas(cols, rows);
  const bx = bg.getContext('2d');
  const img = bx.createImageData(cols, rows);
  const cum = [0];
  shots.forEach((s, i) => cum.push(cum[i] + (s.res.depth || 0)));
  const bodyEnd = H - L.FOOT;
  const depthAtY = (y) => {
    if (y >= bodyEnd) return cum[n] + (y - bodyEnd) * 6;
    const i = Math.max(0, Math.min(n - 1, Math.floor((y - L.HEAD) / (L.PROMPT + L.PH + L.BAR + L.GAP))));
    const y0 = frameY(i), y1 = i === n - 1 ? bodyEnd : frameY(i + 1);
    const k = Math.max(0, Math.min(1, (y - y0) / (y1 - y0)));
    return cum[i] + (cum[i + 1] - cum[i]) * k;
  };
  for (let ry = 0; ry < rows; ry++) {
    const y = ry * B;
    let pal, f;
    if (y < L.HEAD) {
      pal = SKY;
      f = Math.min(SKY.length - 1.001, (y / L.HEAD) * (SKY.length - 1));
    } else {
      pal = SEA;
      f = seaIdx(frac(depthAtY(y)) * 1.04 + 0.02);
    }
    for (let rx = 0; rx < cols; rx++) {
      let ff = f;
      if (y >= L.HEAD && y < L.HEAD + 700 && (rx + ry * 0.55) % 26 < 4) ff = Math.max(0, ff - 0.8 * (1 - (y - L.HEAD) / 700));
      const i0 = Math.floor(ff);
      const col = pal[ff - i0 > BAYER[(ry & 3) * 4 + (rx & 3)] ? i0 + 1 : i0];
      const o = (ry * cols + rx) * 4;
      img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
    }
  }
  bx.putImageData(img, 0, 0);
  x.imageSmoothingEnabled = false;
  x.drawImage(bg, 0, 0, cols * B, rows * B);

  // ---- the sky: sun, clouds, the jetty and its booth
  pixelDisc(x, 520, 64, 13, 'rgba(255,236,170,0.35)', 3);
  pixelDisc(x, 520, 64, 9, '#fff3c4', 3);
  x.drawImage(sprite('cloudL', 3), 300, 20);
  x.drawImage(sprite('cloudS', 3), 12, 70);
  const hy = L.HEAD;
  x.fillStyle = '#5b3a24';
  for (let px = 6; px < 120; px += 24) x.fillRect(px, hy - 9, 6, 24);
  x.fillStyle = '#8a5a3c';
  x.fillRect(0, hy - 15, 126, 6);
  x.fillStyle = '#a8704a';
  x.fillRect(0, hy - 18, 126, 3);
  const bs = size('booth');
  x.drawImage(sprite('booth', 3), 40, hy - 15 - bs.h * 3);
  x.fillStyle = '#e6f6ff';
  for (let px = 126; px < L.W; px += 3) if (Math.sin(px * 0.11) + Math.sin(px * 0.037 + 2) > 0.9) x.fillRect(px, hy, 3, 3);

  // ---- title
  x.font = `400 14px ${FONTS.px}`;
  const tag = `${label || `shoot no. ${String(no).padStart(3, '0')}`} · ${fmtDate(date)}`.toUpperCase();
  const tw = x.measureText(tag).width + 20;
  x.fillStyle = NAVY;
  x.fillRect(L.W / 2 - tw / 2, 16, tw, 24);
  x.fillStyle = CREAM;
  x.textAlign = 'center';
  x.fillText(tag, L.W / 2, 33);
  bigText(x, 'NOBODY', L.W / 2, 104, 56);
  bigText(x, 'POSED THAT', L.W / 2 + 22, 158, 38);
  if (gold) {
    sparkle(x, 92, 74, 4);
    sparkle(x, 470, 124, 3);
  }

  // ---- the poses
  shots.forEach((s, i) => {
    const y0 = frameY(i);
    const t = POSE_TIERS[s.res.tier] || POSE_TIERS.nothing;
    // the prompt
    const ptxt = `${i + 1} · ${s.prompt}`;
    const fs = fitFont(x, ptxt, 500, FONTS.body, 20, L.W - 60);
    shadowText(x, ptxt, L.W / 2, y0 + 28, `500 ${fs}px ${FONTS.body}`, CREAM, 'center');
    // the photo in a chunky frame
    const py = y0 + L.PROMPT;
    x.fillStyle = 'rgba(4,13,31,0.45)';
    x.fillRect(L.M - 8 + 6, py - 8 + 8, L.PH + 16, L.PH + 16);
    x.fillStyle = NAVY;
    x.fillRect(L.M - 11, py - 11, L.PH + 22, L.PH + 22);
    x.fillStyle = gold || s.res.tier === 'nobody' ? SUN : CREAM;
    x.fillRect(L.M - 8, py - 8, L.PH + 16, L.PH + 16);
    x.imageSmoothingEnabled = true;
    if (s.img) x.drawImage(s.img, L.M, py, L.PH, L.PH);
    x.imageSmoothingEnabled = false;
    // depth tag on the bottom corner
    const dtxt = s.res.depth ? `-${metres(s.res.depth)}` : '0 m';
    x.font = `700 16px ${FONTS.px}`;
    const dw = x.measureText(dtxt.toUpperCase()).width + 18;
    x.fillStyle = NAVY;
    x.fillRect(L.M + L.PH - dw + 14, py + L.PH - 16, dw, 28);
    x.fillStyle = SUN;
    x.textAlign = 'left';
    x.fillText(dtxt.toUpperCase(), L.M + L.PH - dw + 23, py + L.PH + 4);
    // tier badge + what you struck
    const by = py + L.PH + 18;
    x.font = `700 15px ${FONTS.px}`;
    const word = t.word.toUpperCase();
    const ww = x.measureText(word).width + 18;
    x.fillStyle = NAVY;
    x.fillRect(L.M - 3, by - 3, ww + 6, 30);
    x.fillStyle = t.color;
    x.fillRect(L.M, by, ww, 24);
    x.fillStyle = t.ink;
    x.fillText(word, L.M + 9, by + 17);
    const what = s.res.tier === 'nobody' ? 'an original' : s.res.tier === 'nothing' ? 'the booth missed you' : s.res.label ? `"${s.res.label}"` : 'a rare one';
    const wfs = fitFont(x, what, 600, FONTS.body, 19, L.W - 24 - (L.M + ww + 14));
    shadowText(x, what, L.M + ww + 14, by + 19, `600 ${wfs}px ${FONTS.body}`, CREAM);
    const note = s.ix && s.res.tier !== 'nothing' ? `${s.res.note} · deeper than ${Math.floor(s.ix.deeperThan * 100)}% of ${s.ix.of.toLocaleString('en-GB')} poses` : s.res.note;
    const nfs = fitFont(x, note, 400, FONTS.body, 16, L.W - L.M - 20);
    shadowText(x, note, L.M, by + 50, `400 ${nfs}px ${FONTS.body}`, 'rgba(255,246,227,0.86)');
  });

  // margins: a little sea life on the way down
  const deco = [['fish', 3, 18, 0.35], ['fishB', 3, L.W - 52, 0.55], ['jelly', 3, 22, 0.4], ['turtle', 2, L.W - 58, 0.6]];
  shots.forEach((s, i) => {
    const d = deco[i % deco.length];
    const y0 = frameY(i) + L.PROMPT + L.PH * d[3];
    if (frac(cum[i + 1]) < 0.55 || d[0] === 'jelly') x.drawImage(sprite(d[0], d[1], i % 2 === 1), d[2], y0);
    x.fillStyle = 'rgba(217,243,255,0.7)';
    for (let b = 0; b < 5; b++) {
      const bxp = (i % 2 ? L.W - 40 : 26) + Math.round(r() * 20), byp = frameY(i) + 80 + Math.round(r() * 300);
      x.fillRect(bxp, byp, 3, 3);
    }
  });

  // ---- the bottom: how deep you got
  const fy = bodyEnd;
  x.fillStyle = 'rgba(3,8,20,0.35)';
  x.fillRect(0, fy, L.W, L.FOOT);
  // glow + anglerfish
  const ax = 34, ay = fy + 92;
  for (let rr = 15; rr > 3; rr -= 2) pixelDisc(x, ax + 10, ay + 8, rr, `rgba(255,228,92,${(gold ? 0.16 : 0.09) + (15 - rr) * 0.012})`, 3);
  x.drawImage(sprite('angler', 5), ax, ay);
  if (v.edition !== 'sea') {
    // the sea floor
    x.fillStyle = '#2a2140';
    for (let px = 0; px < L.W; px += 3) {
      const bump = Math.round(Math.sin(px * 0.07) * 4 + Math.sin(px * 0.023 + 1) * 6);
      x.fillRect(px, H - 34 + bump, 3, 60);
    }
    x.fillStyle = '#1f6b4f';
    for (const wx of [210, 228, 470, 486, 560]) for (let k = 0; k < 9; k++) x.fillRect(wx + Math.round(Math.sin(k * 0.8 + wx) * 3), H - 40 - k * 4, 3, 4);
  }
  const rx0 = 212;
  shadowText(x, gold ? 'ONE OF ONE · YOU SANK' : 'YOU SANK', rx0, fy + 52, `400 15px ${FONTS.px}`, gold ? SUN : CREAM);
  x.font = `700 50px ${FONTS.px}`;
  const big = metres(v.depth).toUpperCase();
  const bfs = fitFont(x, big, 700, FONTS.px, 50, L.W - rx0 - 18);
  x.font = `700 ${bfs}px ${FONTS.px}`;
  x.textAlign = 'left';
  x.fillStyle = NAVY2;
  x.fillText(big, rx0 + 3, fy + 108);
  x.fillStyle = gold ? SUN : CREAM;
  x.fillText(big, rx0, fy + 105);
  shadowText(x, v.title, rx0, fy + 146, `700 30px ${FONTS.body}`, gold ? SUN : CORAL);
  const sfs = fitFont(x, v.sub, 400, FONTS.body, 17, L.W - rx0 - 18);
  shadowText(x, v.sub, rx0, fy + 174, `400 ${sfs}px ${FONTS.body}`, 'rgba(255,246,227,0.85)');
  const orig = v.originals === 1 ? '1 pose nobody had struck' : `${v.originals} poses nobody had struck`;
  shadowText(x, `${n} poses · ${orig}`, rx0, fy + 200, `400 15px ${FONTS.body}`, 'rgba(255,246,227,0.7)');

  // ---- one of one: a gold frame round the whole strip
  if (gold) {
    x.fillStyle = SUN;
    x.fillRect(0, 0, L.W, 9); x.fillRect(0, H - 9, L.W, 9); x.fillRect(0, 0, 9, H); x.fillRect(L.W - 9, 0, 9, H);
    x.fillStyle = '#c99a1e';
    x.fillRect(9, 9, L.W - 18, 3); x.fillRect(9, H - 12, L.W - 18, 3); x.fillRect(9, 9, 3, H - 18); x.fillRect(L.W - 12, 9, 3, H - 18);
    // sparkles in the margins, never on a face
    for (let k = 0; k < 16; k++) sparkle(x, k % 2 ? 22 + r() * 40 : L.W - 62 + r() * 40, L.HEAD + 40 + r() * (H - L.HEAD - L.FOOT - 60), 2 + Math.round(r() * 2), r() < 0.5 ? SUN : '#ffffff');
  }
  return c;
}

export const fmtDate = (d = new Date()) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).toLowerCase();
