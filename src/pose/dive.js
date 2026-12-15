// The dive after each pose: your photo, in a little bell on a cable, plunges
// past everyone else's poses for the prompt (common ones crowd near the top,
// rare ones sit deep) and stops at the depth your pose earned.

import { crowdDepths, dist, R, POSE_TIERS, metres, PER_POSE, indexLine } from './sig.js';

const $ = (s) => document.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PX = 3; // canvas pixel size

// res: judgePose result, ix: indexPose result, base: total depth before this pose
export async function runDive({ res, ix, crowd, base, img, prompt, round, of, top, sound, scene, setDepth, fast = false }) {
  const box = $('#dive');
  const cv = $('#diveSea');
  const x = cv.getContext('2d');
  const ticks = $('#diveTicks');
  const tags = $('#diveTags');
  const diver = $('#diver');
  const passed = $('#passed');
  const badge = $('#diveBadge');
  const W = box.clientWidth || innerWidth, H = box.clientHeight || innerHeight;
  cv.width = Math.ceil(W / PX);
  cv.height = Math.ceil(H / PX);
  const mpp = Math.max(900, Math.min(1400, H * 1.6)) / H; // metres per css pixel
  const DIVER_Y = 0.34;

  // everyone's poses as dots at the depth they sank to
  const depths = crowdDepths(crowd);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const dots = [];
  const step = Math.max(1, Math.floor(crowd.n / 420));
  crowd.pts.forEach((p, i) => {
    const mine = res.vec && dist(res.vec, p) < R;
    if (!mine && i % step) return;
    dots.push({ x: 0.04 + rnd() * 0.8, d: base + depths[i], j: (rnd() - 0.5) * 70, mine, arms: Math.floor(rnd() * 3) });
  });
  const sortedDepths = depths.slice().sort((a, b) => a - b);
  const passedAt = (m) => {
    let lo = 0, hi = sortedDepths.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sortedDepths[mid] < m - base) lo = mid + 1; else hi = mid; }
    return lo;
  };

  // labels for the crowd favourites, at the depth each one sinks to
  const pct = (s) => (s < 0.01 ? '<1%' : `${Math.round(s * 100)}%`);
  tags.replaceChildren(...top.map((t, i) => {
    const el = document.createElement('span');
    el.className = 'tag' + (t.label === res.label ? ' you' : '');
    el.textContent = `${t.label} · ${pct(t.share)}`;
    el.dataset.d = base + t.depth;
    el.dataset.dx = i;
    return el;
  }));

  $('#diverImg').src = (() => {
    const t = document.createElement('canvas');
    t.width = t.height = 220;
    t.getContext('2d').drawImage(img, 0, 0, 220, 220);
    return t.toDataURL('image/jpeg', 0.8);
  })();
  $('#diveTop').textContent = `pose ${round + 1} of ${of} · ${prompt}`;
  badge.className = 'badge dive-badge';
  passed.textContent = '';
  box.classList.add('on');
  document.body.classList.add('diving');
  scene.follow(true);

  const target = base + res.depth;
  let cur = base;
  const draw = () => {
    const camTop = cur - DIVER_Y * H * mpp; // depth at the top of the screen
    const yOf = (d) => (d - camTop) / mpp;
    x.clearRect(0, 0, cv.width, cv.height);
    // the surface, if it's on screen
    const sy = yOf(0);
    if (sy > -10 && sy < H) {
      x.fillStyle = 'rgba(230,246,255,0.8)';
      for (let i = 0; i < cv.width; i += 2) x.fillRect(i, Math.round(sy / PX + Math.sin(i * 0.4 + performance.now() / 300)), 1, 1);
    }
    // ruler down the right side
    const rx = Math.round((W - 34) / PX);
    x.fillStyle = 'rgba(255,246,227,0.35)';
    x.fillRect(rx, 0, 1, cv.height);
    const first = Math.max(0, Math.ceil(camTop / 100) * 100);
    for (let m = first; m < camTop + H * mpp; m += 100) {
      const y = Math.round(yOf(m) / PX);
      x.fillStyle = m % 500 ? 'rgba(255,246,227,0.35)' : 'rgba(255,246,227,0.8)';
      x.fillRect(rx - (m % 500 ? 2 : 4), y, m % 500 ? 2 : 4, 1);
    }
    // everyone's poses
    // everyone's poses, as tiny people (yours in yellow: the ones who struck the same pose)
    for (const d of dots) {
      const y = yOf(d.d) + d.j;
      if (y < -12 || y > H + 12) continue;
      const px = Math.round((d.x * W) / PX), py = Math.round(y / PX);
      x.fillStyle = d.mine ? '#ffe45c' : 'rgba(255,246,227,0.6)';
      x.fillRect(px, py, 1, 1); // head
      x.fillRect(px, py + 1, 1, 2); // body
      x.fillRect(px - 1, py + 3, 1, 1); x.fillRect(px + 1, py + 3, 1, 1); // legs
      if (d.arms === 0) { x.fillRect(px - 1, py, 1, 1); x.fillRect(px + 1, py, 1, 1); } // arms up
      else if (d.arms === 1) { x.fillRect(px - 1, py + 1, 1, 1); x.fillRect(px + 1, py + 1, 1, 1); } // arms out
      else { x.fillRect(px - 1, py + 2, 1, 1); x.fillRect(px + 1, py, 1, 1); } // one up
    }
    // ruler numbers
    const labels = [];
    for (let m = Math.max(0, Math.ceil(camTop / 500) * 500); m < camTop + H * mpp; m += 500) labels.push(m);
    while (ticks.children.length < labels.length) ticks.append(document.createElement('span'));
    [...ticks.children].forEach((el, i) => {
      const m = labels[i];
      el.hidden = m === undefined;
      if (m === undefined) return;
      el.textContent = m ? `-${metres(m)}` : '0 m';
      el.style.transform = `translateY(${Math.round(yOf(m)) - 7}px)`;
    });
    for (const el of tags.children) {
      const y = yOf(Number(el.dataset.d)) + Number(el.dataset.dx) * 22 - 10;
      el.style.transform = `translateY(${Math.round(y)}px)`;
      el.hidden = y < 100 || y > H - 20; // clear of the header and prompt pill
    }
    diver.style.transform = `translate(-50%, ${Math.round(Math.sin(performance.now() / 260) * 3)}px)`;
    passed.textContent = cur > base + 1 ? `passed ${passedAt(cur).toLocaleString('en-GB')} poses` : '';
    setDepth(cur, false);
  };

  // the plunge: speeds up, slows into the landing, a little bob
  const k = res.depth / PER_POSE;
  const dur = (fast ? 0.4 : 1) * (700 + 2400 * Math.pow(k, 0.7));
  await sleep(fast ? 80 : 280);
  if (res.depth > 0) sound?.dive?.(k);
  const t0 = performance.now();
  let lastBubble = 0;
  await new Promise((done) => {
    const frame = () => {
      const t = Math.min(1, (performance.now() - t0) / dur);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      cur = base + (target - base) * e;
      if (performance.now() - lastBubble > 160 && t < 0.9 && res.depth > 0) {
        lastBubble = performance.now();
        scene.bubble(2 + Math.round(k * 3), 0.5);
      }
      draw();
      if (t < 1) setTimeout(frame, 16);
      else done();
    };
    frame();
  });
  const settle = performance.now();
  while (performance.now() - settle < (fast ? 120 : 420)) {
    const s = (performance.now() - settle) / 420;
    cur = Math.max(0, target + Math.sin(s * Math.PI * 2) * 18 * (1 - s) * (res.depth > 0 ? 1 : 0.3));
    draw();
    await sleep(16);
  }
  cur = target;
  draw();

  // landing: what you struck, and where it sits among everyone's
  const tier = POSE_TIERS[res.tier];
  badge.style.setProperty('--tier', tier.color);
  badge.style.setProperty('--tier-ink', tier.ink);
  badge.innerHTML = '<b></b><span></span><em></em>';
  badge.children[0].textContent = tier.word;
  badge.children[1].textContent = res.tier === 'nobody' ? 'nobody has posed this. yet'
    : res.tier === 'nothing' ? 'the booth couldn\'t see you'
    : res.label ? `${res.label} · ${res.note}` : res.note;
  badge.children[2].textContent = res.tier === 'nothing' ? '' : indexLine(ix);
  badge.className = 'badge dive-badge on' + (res.tier === 'nobody' ? ' gold' : '');
  sound?.stamp();
  if (res.tier === 'nobody') { sound?.sparkle(); scene.flash(); }
  if (res.tier === 'everyone') sound?.womp();
  return {
    // call to put the booth back
    async done(hold) {
      await sleep(hold);
      box.classList.remove('on');
      document.body.classList.remove('diving');
      scene.follow(false);
      setDepth(target, false);
    },
  };
}
