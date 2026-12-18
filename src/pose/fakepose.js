// A painted stand-in for the webcam (?fake) that strikes whatever pose it's told,
// plus a matching fake pose reader, so the booth can be tested without a camera
// or a body. Also draws the sample photos on the start screen.

import { specToLandmarks } from './sig.js';

const SKIN = '#e9b99a', SHIRT = '#2f6fb3', SHIRT2 = '#245a93', HAIR = '#3a2620';

// a cartoon person from landmarks, in the raw (unmirrored) camera frame
export function drawFigure(x, lm, W, H, { bg = true, t = 0 } = {}) {
  if (bg) {
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2c4f7c');
    g.addColorStop(1, '#16304f');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    for (let i = 0; i < W; i += 48) {
      x.fillStyle = i % 96 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.10)';
      x.fillRect(i, 0, 24, H);
    }
    const lg = x.createRadialGradient(W * 0.5, H * 0.25, 10, W * 0.5, H * 0.3, H * 0.75);
    lg.addColorStop(0, 'rgba(255,230,180,0.35)');
    lg.addColorStop(1, 'rgba(255,230,180,0)');
    x.fillStyle = lg;
    x.fillRect(0, 0, W, H);
  }
  const P = (i) => ({ x: lm[i].x * W, y: lm[i].y * H });
  const sa = P(11), sb = P(12);
  const w = Math.hypot(sa.x - sb.x, sa.y - sb.y);
  const S = { x: (sa.x + sb.x) / 2, y: (sa.y + sb.y) / 2 };
  const nose = P(0), ea = P(2), eb = P(5);
  const tilt = Math.atan2(ea.y - eb.y, ea.x - eb.x);
  const hc = { x: (ea.x + eb.x) / 2, y: (ea.y + eb.y) / 2 + w * 0.08 };
  x.lineCap = 'round';
  x.lineJoin = 'round';
  // body
  x.fillStyle = SHIRT;
  x.beginPath();
  x.moveTo(sb.x - w * 0.08, sb.y + w * 0.05);
  x.quadraticCurveTo(S.x, S.y - w * 0.12, sa.x + w * 0.08, sa.y + w * 0.05);
  x.lineTo(sa.x + w * 0.2, H + 10);
  x.lineTo(sb.x - w * 0.2, H + 10);
  x.closePath();
  x.fill();
  // neck + head
  x.fillStyle = SKIN;
  x.fillRect(S.x - w * 0.12, hc.y + w * 0.1, w * 0.24, S.y - hc.y);
  x.save();
  x.translate(hc.x, hc.y);
  x.rotate(tilt);
  x.fillStyle = HAIR;
  x.beginPath();
  x.ellipse(0, -w * 0.06, w * 0.36, w * 0.4, 0, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = SKIN;
  x.beginPath();
  x.ellipse(0, w * 0.04, w * 0.3, w * 0.34, 0, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = HAIR;
  x.beginPath();
  x.ellipse(0, -w * 0.2, w * 0.33, w * 0.17, 0, Math.PI, 0);
  x.fill();
  x.fillStyle = '#2b1c18';
  x.beginPath();
  x.arc(-w * 0.11, 0, w * 0.035, 0, Math.PI * 2);
  x.arc(w * 0.11, 0, w * 0.035, 0, Math.PI * 2);
  x.fill();
  x.strokeStyle = '#a0524a';
  x.lineWidth = w * 0.03;
  x.beginPath();
  x.arc(0, w * 0.12, w * 0.1, 0.25, Math.PI - 0.25);
  x.stroke();
  x.restore();
  // arms (on top of the body)
  const arm = (s, e, h) => {
    x.strokeStyle = SHIRT2;
    x.lineWidth = w * 0.26;
    x.beginPath();
    x.moveTo(s.x, s.y + w * 0.06);
    x.lineTo(e.x, e.y);
    x.stroke();
    x.strokeStyle = SKIN;
    x.lineWidth = w * 0.17;
    x.beginPath();
    x.moveTo(e.x, e.y);
    x.lineTo(h.x, h.y);
    x.stroke();
    x.fillStyle = SKIN;
    x.beginPath();
    x.arc(h.x + (h.x - e.x) * 0.15, h.y + (h.y - e.y) * 0.15, w * 0.13, 0, Math.PI * 2);
    x.fill();
  };
  arm(sa, P(13), P(15));
  arm(sb, P(14), P(16));
}

// sample photo for the start screen: a figure striking `spec`, mirrored like a booth photo
export function samplePhoto(spec, size = 560) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  x.translate(size, 0);
  x.scale(-1, 1);
  drawFigure(x, specToLandmarks(spec, { vw: size, vh: size, cy: 0.62, w: size * 0.3 }), size, size);
  return c;
}

// the test camera: a person who moves into whatever pose `setSpec` asks for
export function fakePoseCamera(portrait = false) {
  const W = portrait ? 720 : 1280, H = portrait ? 1280 : 720;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  const opts = { vw: W, vh: H, cy: portrait ? 0.5 : 0.62, w: Math.min(W, H) * (portrait ? 0.3 : 0.36) };
  let from = specToLandmarks({}, opts), to = from, t0 = 0;
  let current = from;
  const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
  const draw = (now) => {
    const k = ease(Math.min(1, (now - t0) / 420));
    const sway = Math.sin(now / 900) * 0.004;
    current = to.map((p, i) => ({ ...p, x: from[i].x + (p.x - from[i].x) * k + sway, y: from[i].y + (p.y - from[i].y) * k }));
    drawFigure(x, current, W, H);
    x.save();
    x.translate(W, 0);
    x.scale(-1, 1); // reads the right way round once the preview mirrors it
    x.fillStyle = 'rgba(255,255,255,0.55)';
    x.font = '22px sans-serif';
    x.fillText('test camera (?fake)', 24, H - 20);
    x.restore();
  };
  const loop = (now) => { draw(now); frame = requestAnimationFrame(loop); };
  let frame = requestAnimationFrame(loop);
  draw(performance.now());
  const polling = setInterval(() => draw(performance.now()), 120);
  return {
    stream: c.captureStream(30),
    stop() {
      cancelAnimationFrame(frame);
      clearInterval(polling);
    },
    setSpec(spec) {
      from = current;
      to = specToLandmarks(spec, opts);
      t0 = performance.now();
    },
    // what the fake pose reader "sees"
    latest: () => ({ lm: current, t: performance.now() }),
    size: () => [W, H],
  };
}
