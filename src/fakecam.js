// A painted stand-in for the webcam (?fake), so the booth can be tested
// without a camera. Her expression changes every second or so, so the
// four photos come out different. ?fake=portrait gives a phone-shaped feed.

export function fakeCamera(portrait = false) {
  const W = portrait ? 720 : 1280, H = portrait ? 1280 : 720;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  const draw = (t) => {
    const s = t / 1000;
    // booth curtain wall
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#e8d6bf');
    g.addColorStop(1, '#b89a7c');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    for (let i = 0; i < W; i += 46) {
      x.fillStyle = i % 92 ? 'rgba(120,70,50,0.10)' : 'rgba(255,240,220,0.12)';
      x.fillRect(i, 0, 23, H);
    }
    // lamp glow
    const lg = x.createRadialGradient(W * 0.83, H * 0.3, 10, W * 0.83, H * 0.3, H * 0.5);
    lg.addColorStop(0, 'rgba(255,214,150,0.8)');
    lg.addColorStop(1, 'rgba(255,214,150,0)');
    x.fillStyle = lg;
    x.fillRect(0, 0, W, H);
    // person
    const px = W / 2 + Math.sin(s * 0.6) * 24, py = H * 0.44 + Math.sin(s * 0.9) * 6;
    const mood = Math.floor(s / 1.1) % 4;
    x.fillStyle = '#3d5a80';
    x.beginPath();
    x.ellipse(px, py + 360, 270, 220, 0, Math.PI, 0);
    x.fill();
    x.fillStyle = '#e9b99a';
    x.fillRect(px - 38, py + 70, 76, 80);
    x.beginPath();
    x.ellipse(px, py, 108, 132, 0, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = '#3a2620';
    x.beginPath();
    x.ellipse(px, py - 60, 122, 92, 0, Math.PI, 0);
    x.fill();
    x.fillRect(px - 122, py - 62, 34, 170);
    x.fillRect(px + 88, py - 62, 34, 170);
    x.fillStyle = '#2b1c18';
    x.strokeStyle = '#2b1c18';
    x.lineWidth = 6;
    x.lineCap = 'round';
    if (mood === 2) {
      x.beginPath(); x.arc(px - 38, py + 6, 12, Math.PI * 1.1, Math.PI * 1.9); x.stroke();
      x.beginPath(); x.arc(px + 38, py + 6, 12, Math.PI * 1.1, Math.PI * 1.9); x.stroke();
    } else {
      const r = mood === 1 ? 12 : 9;
      x.beginPath(); x.arc(px - 38, py + 4, r, 0, Math.PI * 2); x.arc(px + 38, py + 4, r, 0, Math.PI * 2); x.fill();
    }
    x.strokeStyle = '#a0524a';
    x.fillStyle = '#7a2e2a';
    x.beginPath();
    if (mood === 0) { x.arc(px, py + 48, 28, 0.2, Math.PI - 0.2); x.stroke(); }
    else if (mood === 1) { x.ellipse(px, py + 62, 18, 24, 0, 0, Math.PI * 2); x.fill(); }
    else if (mood === 2) { x.moveTo(px - 34, py + 48); x.quadraticCurveTo(px, py + 92, px + 34, py + 48); x.closePath(); x.fill(); }
    else { x.moveTo(px - 26, py + 62); x.lineTo(px + 26, py + 56); x.stroke(); }
    // hand up on some moods
    if (mood === 2 || mood === 3) {
      const hx = px + 210, hy = py + 40 - (mood === 2 ? 60 : 0);
      x.fillStyle = '#e9b99a';
      x.beginPath(); x.ellipse(hx, hy, 46, 58, 0.2, 0, Math.PI * 2); x.fill();
      x.fillRect(hx - 22, hy - 110, 18, 70);
      x.fillRect(hx + 4, hy - 116, 18, 76);
    }
    x.fillStyle = 'rgba(40,30,25,0.55)';
    x.font = '22px sans-serif';
    x.fillText('test camera (?fake)', 24, H - 20);
  };
  const loop = (t) => { draw(t); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  draw(0);
  // keep drawing when rAF is throttled (hidden pane), so captured frames move
  setInterval(() => draw(performance.now()), 250);
  return c.captureStream(30);
}
