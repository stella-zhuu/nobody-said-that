// Krillion Photobooth Edition: a photo booth that sinks.
// Four pose prompts, a few seconds each. The camera reads your pose; the rarer it
// is against everyone else's, the deeper the booth sinks. Prints a strip of all four.

import { SHOOT_LEN, MAX_DEPTH, buildPoseCrowd, judgePose, poseVerdict, signature, medianSig, pack, unpack, POSE_TIERS, metres, zoneAt, topPoses, indexPose, indexLine, indexFromHistogram } from './sig.js';
import { runDive } from './dive.js';
import { poseById, pickPoses, dailyPoses, shootNo, POSE_PROMPTS } from './prompts.js';
import { Scene } from './scene.js';
import { renderPoseStrip, snapSquare, fmtDate } from './strip.js';
import { fakePoseCamera } from './fakepose.js';
import { Sound } from '../sound.js';
import { drawWordmark, WORDMARK_WIDTH, WORDMARK_HEIGHT } from './wordmark.js';

const $ = (s) => document.querySelector(s);
const Q = new URLSearchParams(location.search);
const FAKE = Q.has('fake');
const FAST = Q.has('fast');
const fast = () => FAST;
const T = {
  pose: Math.max(3, Number(Q.get('secs')) || 6),
  reveal: FAST ? 700 : 3000, // how long the landing stays up
  between: FAST ? 200 : 500,
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const touch = matchMedia('(pointer: coarse)').matches;
const TODAY = shootNo();
const pad3 = (n) => String(n).padStart(3, '0');

const video = $('#video');
const scene = new Scene($('#sea'));
let sound = null;
let soundOn = true;
let state = 'start';
let ids = [];
let lastSet = [];
let label = '';
let mode = 'daily';
let round = 0;
let shots = [];
let depth = 0;
let reader = null;
let fake = null;
let sigs = []; // recent pose readings: {t, s}
let timer = 0;
let deadline = 0;
let lastSec = 0;
let retried = false;
let stripBlob = null;
let stripUrl = null;
let lastVerdict = null;
const hooks = { plan: null };

// ---------- small helpers ----------

function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === id));
  window.scrollTo(0, 0);
}
let toastT = 0;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('on'), ms);
}
function hint(msg, loud = false) {
  const h = $('#hint');
  h.textContent = msg;
  h.classList.toggle('loud', loud);
}
async function fetchJSON(url, opts = {}, ms = 1800) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ac.signal });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}
// Fetch the prompt crowd and the global baseline from the same snapshot.
function storedFor(id) {
  return fetchJSON(`/api/posed?p=${encodeURIComponent(id)}&index`);
}
async function remember(id, res) {
  if (FAKE || !res.vec) return;
  await fetchJSON('/api/posed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ p: id, s: pack(res.vec) }),
  });
}
function cameraTrouble(err) {
  const n = err?.name || '';
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'the camera\'s blocked. allow camera access and try again. if you\'re in Instagram, try opening the booth in Safari or Chrome.';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'no camera found: plug one in, then try again';
  if (n === 'NotReadableError' || n === 'AbortError') return 'your camera\'s busy in another app: close it, then try again';
  if (n === 'NoMediaDevices') return 'this browser can\'t open the camera here. try opening the booth in Safari or Chrome.';
  return 'the camera didn\'t start. try again?';
}

function releaseCamera() {
  (reader ?? fake)?.stop?.();
  video.srcObject?.getTracks().forEach((track) => track.stop());
  video.srcObject = null;
  reader = null;
  fake = null;
  sigs = [];
  lastSeenT = 0;
}
async function fontsReady() {
  try {
    await Promise.all([
      document.fonts.load('700 56px "Silkscreen"'),
      document.fonts.load('400 14px "Silkscreen"'),
      document.fonts.load('400 16px "Pixelify Sans"'),
      document.fonts.load('600 19px "Pixelify Sans"'),
      document.fonts.load('700 30px "Pixelify Sans"'),
    ]);
  } catch {}
  await document.fonts.ready;
}

// ---------- the depth readout ----------

let shownDepth = 0;
function setDepth(m, animate = true) {
  const from = shownDepth;
  shownDepth = m;
  scene.setDepth(m);
  $('#depthFill').style.height = `${(m / MAX_DEPTH) * 100}%`;
  $('#depthZone').textContent = zoneAt(m);
  const num = $('#depthNum');
  if (!animate || m === from) {
    num.textContent = m ? `-${metres(m)}` : '0 m';
    return;
  }
  const d = $('.hud .depth');
  d.classList.remove('drop');
  void d.offsetWidth;
  d.classList.add('drop');
  const t0 = performance.now(), dur = 1300;
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / dur);
    num.textContent = `-${metres(from + (m - from) * (1 - Math.pow(1 - k, 3)))}`;
    if (k < 1) setTimeout(step, 40);
  };
  step();
}

// ---------- reading the pose, drawing the bones ----------

const bones = $('#bones');
const bx = bones.getContext('2d');
const LINKS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [7, 8]];
let lastSeenT = 0;
let showBones = false;

function camMap() {
  const cam = $('#cam');
  const w = cam.clientWidth, h = cam.clientHeight;
  const [vw, vh] = reader?.size() || [1280, 720];
  const k = Math.max(w / vw, h / vh);
  const ox = (w - vw * k) * 0.5, oy = (h - vh * k) * 0.38;
  // raw camera coords -> mirrored, cropped preview coords
  return { w, h, at: (p) => [w - (ox + p.x * vw * k), oy + p.y * vh * k] };
}

function readPose() {
  if (!reader) return;
  const got = reader.latest();
  if (!got || got.t === lastSeenT) return;
  lastSeenT = got.t;
  const [vw, vh] = reader.size();
  const s = got.lm ? signature(got.lm, vw, vh) : null;
  sigs.push({ t: performance.now(), s });
  if (sigs.length > 60) sigs.shift();
  drawBones(got.lm, !!s);
}

function drawBones(lm, ok) {
  const PX = 4;
  const m = camMap();
  const W = Math.max(1, Math.round(m.w / PX)), H = Math.max(1, Math.round(m.h / PX));
  if (bones.width !== W || bones.height !== H) { bones.width = W; bones.height = H; }
  bx.clearRect(0, 0, W, H);
  if (!showBones || !lm) return;
  const pt = (i) => {
    const [px, py] = m.at(lm[i]);
    return [Math.round(px / PX), Math.round(py / PX)];
  };
  const seen = (i) => (lm[i].visibility ?? 1) > 0.4;
  bx.fillStyle = ok ? 'rgba(255,228,92,0.9)' : 'rgba(255,122,89,0.8)';
  for (const [a, b] of LINKS) {
    if (!seen(a) || !seen(b)) continue;
    const [x0, y0] = pt(a), [x1, y1] = pt(b);
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i += 2) bx.fillRect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 1, 1);
  }
  bx.fillStyle = '#fff6e3';
  for (const i of [0, 11, 12, 13, 14, 15, 16]) {
    if (!seen(i)) continue;
    const [px, py] = pt(i);
    bx.fillRect(px - 1, py - 1, 3, 3);
  }
}

function poseLoop() {
  readPose();
  requestAnimationFrame(poseLoop);
}
requestAnimationFrame(poseLoop);
setInterval(readPose, 100); // rAF stalls in background tabs

// ---------- start screen ----------

const dareIds = (Q.get('set') || '').split(',').filter((id) => poseById(id));
const requestedBeat = Math.max(0, parseInt(Q.get('beat'), 10) || 0);
const legacyDare = requestedBeat > 0 && Q.get('scale') !== 'fixed';
let dare = dareIds.length === SHOOT_LEN && new Set(dareIds).size === SHOOT_LEN
  ? { ids: dareIds, beat: legacyDare ? 0 : Math.min(MAX_DEPTH, requestedBeat) }
  : null;
const wordmark = $('#wordmark');
wordmark.width = WORDMARK_WIDTH * 20;
wordmark.height = WORDMARK_HEIGHT * 29;
drawWordmark(wordmark.getContext('2d'), 0, 0, wordmark.width);

$('#kicker').textContent = `Pose dive ${pad3(TODAY)} · ${fmtDate()}`;
$('#tierGuide').replaceChildren(...Object.entries(POSE_TIERS).filter(([key]) => key !== 'nothing').map(([, tier]) => {
  const item = document.createElement('li');
  item.textContent = tier.word;
  item.style.setProperty('--tier', tier.color);
  return item;
}));
if (FAKE) {
  $('#demoLink').textContent = 'Use live camera';
  $('#demoLink').href = '/pose';
  $('#cameraNote').textContent = 'Demo camera is on. Demo poses are excluded from the shared index.';
}
$('#shootLabel').textContent = `shoot no. ${pad3(TODAY)}`;
$('#secsRule').textContent = `${T.pose} seconds`;
if (dare) {
  const d = $('#dareIn');
  d.hidden = false;
  d.textContent = dare.beat ? `you've been dared: same four poses, and the depth to beat is ${metres(dare.beat)}.` : 'you\'ve been dared: same four poses as your friend. strike what they didn\'t.';
  $('#go').textContent = 'take the dare';
}

$('#sndOpt').onclick = () => {
  soundOn = !soundOn;
  if (sound) sound.on = soundOn;
  $('#sndOpt').setAttribute('aria-pressed', String(soundOn));
  $('#sndOpt').textContent = soundOn ? 'sound on' : 'sound off';
};

async function enter(which = dare ? 'dare' : 'daily', fromPrint = false) {
  const go = $('#go');
  if (go.disabled) return;
  const setBusy = (busy) => {
    go.disabled = busy;
    $('#goRandom').disabled = busy;
    $('#again').disabled = busy;
  };
  setBusy(true);
  const note = $(fromPrint ? '#replayNote' : '#startNote');
  note.textContent = 'waking up the camera…';
  sound ??= new Sound();
  sound.on = soundOn;
  sound.resume();
  try {
    if (!video.srcObject) {
      if (FAKE) {
        fake = fakePoseCamera(Q.get('fake') === 'portrait');
        video.srcObject = fake.stream;
      } else {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no getUserMedia'), { name: 'NoMediaDevices' });
        video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      }
    }
    await video.play();
  } catch (err) {
    console.warn('camera did not start', err);
    releaseCamera();
    note.textContent = cameraTrouble(err);
    setBusy(false);
    return;
  }
  if (!reader) {
    if (fake) reader = fake;
    else {
      note.textContent = 'loading the pose reader…';
      let loading;
      try {
        const { poseReader } = await import('./detector.js');
        loading = poseReader(video);
        reader = await Promise.race([loading, sleep(25000).then(() => { throw new Error('timeout'); })]);
      } catch (err) {
        console.warn('pose reader did not load', err);
        loading?.then((lateReader) => lateReader.stop()).catch(() => {});
        releaseCamera();
        note.textContent = 'the pose reader didn\'t load. check your connection and try again';
        setBusy(false);
        return;
      }
    }
  }
  note.textContent = '';
  await fontsReady();
  show('booth');
  setBusy(false);
  scene.setMode('booth');
  if (which === 'dare' && dare) start(dare.ids, 'dare', 'dare shoot');
  else if (which === 'random') start(pickPoses(lastSet), 'random', 'free shoot');
  else start(dailyPoses(), 'daily', `shoot no. ${pad3(TODAY)}`);
}
$('#go').onclick = () => enter();
$('#goRandom').onclick = () => enter('random');

// ---------- the booth ----------

function buildReel() {
  $('#reel').replaceChildren(...ids.map((_, i) => {
    const el = document.createElement('i');
    el.textContent = i + 1;
    return el;
  }));
}

async function start(set, m, lbl) {
  ids = set;
  lastSet = set;
  mode = m;
  label = lbl;
  round = 0;
  shots = [];
  depth = 0;
  $('#shootLabel').textContent = lbl;
  buildReel();
  setDepth(0, false);
  await framing();
  nextPrompt();
}

// before the first pose: make sure the booth can see shoulders
async function framing() {
  state = 'framing';
  showBones = true;
  $('#pnum').textContent = 'get in frame';
  $('#secs').textContent = '';
  $('#ptext').textContent = 'step back till your shoulders and hands fit in the square';
  $('#tbar').style.transform = 'scaleX(1)';
  hint('the yellow lines mean it can see you');
  if (fake) fake.setSpec({ a: 'wave', b: 'down' });
  const t0 = performance.now();
  let okSince = 0;
  while (performance.now() - t0 < 12000) {
    await sleep(100);
    const last = sigs.at(-1);
    if (last?.s && performance.now() - last.t < 400) {
      okSince ||= performance.now();
      if (performance.now() - okSince > (FAST ? 200 : 700)) break;
    } else okSince = 0;
  }
  hint(okSince ? 'got you. here we go' : 'can\'t quite see you, but here we go', !okSince);
  if (fake) fake.setSpec({});
  await sleep(FAST ? 200 : 700);
}

function nextPrompt() {
  const p = poseById(ids[round]);
  const card = $('#card');
  $('#pnum').textContent = `pose ${round + 1} of ${ids.length}`;
  $('#ptext').textContent = p.text;
  card.classList.remove('in', 'hurry');
  void card.offsetWidth;
  card.classList.add('in');
  hint(['strike it. the rarer the deeper', 'go weirder', 'nobody likes the obvious one', 'last one. make it count'][round] || 'strike it');
  retried = false;
  showBones = true;
  sigs = [];
  deadline = performance.now() + T.pose * 1000;
  lastSec = 0;
  state = 'pose';
  if (fake) {
    const spec = hooks.plan?.[round] ?? autoFakeSpec(p);
    setTimeout(() => state === 'pose' && fake.setSpec(spec), Math.min(1400, T.pose * 300));
  }
  clearInterval(timer);
  timer = setInterval(tick, 50);
  tick();
}

// the test camera picks a pose: sometimes the favourite, sometimes something odd
function autoFakeSpec(p) {
  const r = Math.random();
  if (r < 0.4) {
    const [, , a, b, mods] = p.c[0];
    return { a, b, ...(mods || {}) };
  }
  if (r < 0.7) {
    const [, , a, b, mods] = p.c[Math.floor(Math.random() * p.c.length)];
    return { a, b, ...(mods || {}) };
  }
  const keys = ['out', 'heart', 'side', 'salute', 'ear', 'v', 'cheek', 'head'];
  return { a: keys[Math.floor(Math.random() * keys.length)], b: keys[Math.floor(Math.random() * keys.length)], tilt: (Math.random() - 0.5) * 0.6 };
}

function tick() {
  if (state !== 'pose') return clearInterval(timer);
  const left = Math.max(0, deadline - performance.now());
  $('#tbar').style.transform = `scaleX(${left / (T.pose * 1000)})`;
  const s = Math.ceil(left / 1000);
  $('#secs').textContent = s;
  $('#card').classList.toggle('hurry', s <= 3);
  if (s !== lastSec && s <= 3 && s > 0) {
    $('#count').innerHTML = `<span>${s}</span>`;
    sound?.beep(s === 1);
  }
  lastSec = s;
  if (left <= 0) capture();
}

async function capture() {
  if (state !== 'pose') return;
  clearInterval(timer);
  const now = performance.now();
  const recent = sigs.filter((e) => now - e.t < 500).map((e) => e.s);
  let sig = medianSig(recent);
  if (!sig) sig = medianSig(sigs.filter((e) => now - e.t < 1500).map((e) => e.s));
  // couldn't see a body: one more go
  if (!sig && !retried) {
    retried = true;
    $('#count').replaceChildren();
    hint('can\'t see your shoulders. step back a bit', true);
    deadline = performance.now() + 3000;
    lastSec = 0;
    timer = setInterval(tick, 50);
    return;
  }
  state = 'reveal';
  $('#count').replaceChildren();
  showBones = false;
  drawBones(null);
  const img = snapSquare(video);
  const flash = $('#flash');
  flash.classList.remove('go');
  void flash.offsetWidth;
  flash.classList.add('go');
  sound?.shutter();

  const p = poseById(ids[round]);
  const snapshot = await storedFor(p.id);
  const crowd = buildPoseCrowd(p, snapshot?.s);
  // Score the same quantized shape the shared index will see.
  const res = judgePose(crowd, sig && unpack(pack(sig)));
  const globalIndex = sig && indexFromHistogram(snapshot?.histogram || [], res.depth);
  const saved = remember(p.id, res);
  const top = topPoses(crowd, 3);
  shots.push({ i: round, id: p.id, prompt: p.text, img, res, top, globalIndex });
  await sleep(fast() ? 120 : 320);

  // the reel thumbnail
  const tier = POSE_TIERS[res.tier];
  const slot = $('#reel').children[round];
  if (slot) {
    const t = document.createElement('canvas');
    t.width = t.height = 160;
    t.getContext('2d').drawImage(img, 0, 0, 160, 160);
    const im = document.createElement('img');
    im.src = t.toDataURL('image/jpeg', 0.75);
    im.alt = '';
    slot.style.setProperty('--tier', tier.color);
    slot.replaceChildren(im);
  }

  // the dive: down past everyone's poses to the depth this one earned
  const ix = indexPose(crowd, res);
  shots.at(-1).ix = ix;
  const base = depth;
  depth += res.depth;
  const d = await runDive({ res, ix, globalIndex, crowd, base, img, prompt: p.text, round, of: ids.length, top, sound, scene, setDepth, fast: fast() });
  await Promise.all([d.done(T.reveal), saved]);
  await sleep(T.between);
  round++;
  if (round < ids.length) nextPrompt();
  else printStrip();
}

// ---------- the print ----------

async function renderCurrent() {
  await fontsReady();
  const c = renderPoseStrip(shots, lastVerdict, { no: TODAY, label: mode === 'daily' ? '' : label, date: new Date(), seed: ids.join() });
  stripBlob = await new Promise((r) => c.toBlob(r, 'image/png'));
  if (stripUrl) URL.revokeObjectURL(stripUrl);
  stripUrl = URL.createObjectURL(stripBlob);
  const img = $('#stripImg');
  img.src = stripUrl;
  await img.decode().catch(() => {});
}

async function renderResultCharts(total) {
  let depthSoFar = 0;
  $('#depthProfile').replaceChildren(...shots.map(({ res }, i) => {
    depthSoFar += res.depth;
    const point = document.createElement('li');
    point.setAttribute('aria-label', `Pose ${i + 1}: ${POSE_TIERS[res.tier].word}, total ${metres(depthSoFar)}`);
    point.style.setProperty('--drop', `${depthSoFar / MAX_DEPTH * 100}%`);
    point.style.setProperty('--tier', POSE_TIERS[res.tier].color);
    point.innerHTML = '<i></i><span></span><b></b>';
    point.querySelector('span').textContent = i + 1;
    point.querySelector('b').textContent = metres(depthSoFar);
    return point;
  }));

  const daily = $('#dailyChart');
  const graph = $('#diveDistribution');
  const axis = $('#depthAxis');
  const note = $('#dailyChartNote');
  daily.hidden = FAKE || mode !== 'daily' || !shots.some(shot => shot.res.tier !== 'nothing');
  graph.hidden = axis.hidden = true;
  if (daily.hidden) return;
  note.textContent = 'Loading today’s dives…';
  const data = await fetchJSON('/api/dive-results', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ shoot: TODAY, run: crypto.randomUUID(), tiers: shots.map(s => s.res.tier) }),
  });
  if (state !== 'print' || lastVerdict.depth !== total) return;
  if (!data?.bins || !data.total) {
    note.textContent = data ? 'You’re the first recorded dive today.' : 'Today’s comparison is unavailable.';
    return;
  }
  const peak = Math.max(1, ...data.bins);
  graph.replaceChildren(...data.bins.map(count => {
    const bar = document.createElement('i');
    bar.style.setProperty('--bar', `${count / peak * 100}%`);
    return bar;
  }));
  const marker = document.createElement('b');
  marker.className = 'your-depth';
  marker.classList.toggle('align-left', total >= MAX_DEPTH * .84);
  const markerLabel = document.createElement('span');
  markerLabel.textContent = 'You';
  marker.append(markerLabel);
  graph.append(marker);
  graph.style.setProperty('--you', `${Math.max(1, Math.min(99, total / MAX_DEPTH * 100))}%`);
  graph.setAttribute('aria-label', `Distribution of ${data.total} other daily dives. Your depth: ${metres(total)}.`);
  note.textContent = `Deeper than ${Math.floor(data.shallower / data.total * 100)}% of ${data.total} other ${data.total === 1 ? 'dive' : 'dives'} today.`;
  graph.hidden = axis.hidden = false;
}

async function printStrip() {
  state = 'print';
  showBones = false;
  releaseCamera();
  $('#dareCopy').hidden = true;
  $('#replayNote').textContent = '';
  lastVerdict = poseVerdict(shots.map((s) => s.res));
  const v = lastVerdict;
  await renderCurrent();
  show('print');
  const out = $('#stripOut');
  $('#viewResults').hidden = true;
  out.classList.remove('printing');
  $('#after').classList.remove('on');
  void out.offsetWidth;
  out.classList.add('printing');
  sound?.printer(3);
  if (v.edition === 'oneofone') setTimeout(() => { sound?.sparkle(); scene.flash(); }, 2900);

  $('#vkicker').textContent = `Dive log · ${label}`;
  $('#vtitle').textContent = v.depth ? `-${metres(v.depth)}` : '0 m';
  $('#vrank').textContent = v.title;
  $('#vsub').textContent = v.sub;
  const dOut = $('#dareOut');
  if (mode === 'dare' && dare && !dare.beat) {
    dOut.textContent = legacyDare ? 'Your friend’s score used the previous depth scale. Send back a fresh dare.' : 'now send yours back to them.';
    dOut.hidden = false;
  } else if (mode === 'dare' && dare) {
    const d = v.depth - dare.beat;
    dOut.textContent = d > 0 ? `you sank ${metres(d)} deeper than your friend. tell them.` : d === 0 ? 'exactly as deep as your friend. suspicious.' : `your friend went ${metres(-d)} deeper. rematch?`;
    dOut.hidden = false;
  } else dOut.hidden = true;

  $('#breakdown').replaceChildren(...shots.map((s) => {
    const t = POSE_TIERS[s.res.tier];
    const li = document.createElement('li');
    li.innerHTML = '<span class="q"></span><span class="t"></span><span class="m"></span><span class="n"></span><span class="g"></span>';
    li.querySelector('.q').textContent = s.prompt;
    const tt = li.querySelector('.t');
    tt.textContent = t.word;
    tt.style.setProperty('--tier', t.color);
    tt.style.setProperty('--tier-ink', t.ink);
    li.querySelector('.m').textContent = s.res.depth ? `↓ ${metres(s.res.depth)}` : '0 m';
    const fav = s.top[0];
    const most = fav && fav.label !== s.res.label ? ` · most struck ${fav.label}` : '';
    const ixt = s.ix && s.res.tier !== 'nothing' ? ` · ${indexLine(s.ix)} for this prompt` : '';
    li.querySelector('.n').textContent = `${s.res.label ? `${s.res.label} · ` : ''}${s.res.note}${ixt}${most}`;
    if (s.globalIndex) li.querySelector('.g').textContent = indexLine(s.globalIndex, 'recorded') + ' across all prompts';
    return li;
  }));
  $('#share').hidden = !(navigator.canShare && navigator.canShare({ files: [new File([stripBlob], 'strip.png', { type: 'image/png' })] }));
  renderResultCharts(v.depth);
  setTimeout(() => {
    if (state !== 'print') return;
    $('#after').classList.add('on');
    $('#viewResults').hidden = false;
  }, 3000);
  if (mode === 'dare') dare = null;
}

const fileName = () => `krillion-photobooth-edition-${label.replace(/[^a-z0-9]+/gi, '-')}.png`;
$('#viewResults').onclick = () => {
  const log = $('#after');
  $('#viewResults').hidden = true;
  log.tabIndex = -1;
  log.focus({ preventScroll: true });
  log.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
};
$('#save').onclick = () => {
  if (!stripUrl) return;
  const a = document.createElement('a');
  a.href = stripUrl;
  a.download = fileName();
  document.body.append(a);
  a.click();
  a.remove();
};
$('#share').onclick = async () => {
  try {
    await navigator.share({ files: [new File([stripBlob], fileName(), { type: 'image/png' })], title: 'Krillion Photobooth Edition' });
  } catch {}
};
$('#dare').onclick = async () => {
  const url = `${location.origin}${location.pathname}?set=${ids.join(',')}&beat=${lastVerdict.depth}&scale=fixed`;
  const text = `I sank to ${metres(lastVerdict.depth)} in Krillion Photobooth Edition. Can you strike a rarer pose?`;
  if (touch && navigator.share) {
    try {
      await navigator.share({ text, url });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast('link copied. send it to the friend who always does the peace sign');
  } catch {
    const copy = $('#dareCopy');
    const link = copy.querySelector('input');
    link.value = url;
    copy.hidden = false;
    link.focus();
    link.select();
  }
};
$('#again').onclick = () => enter('random', true);

// test hooks (also handy in the console)
window.__nsp = {
  get state() { return state; },
  get ids() { return ids; },
  get shots() { return shots; },
  get depth() { return depth; },
  get verdict() { return lastVerdict; },
  get sig() { return sigs.at(-1)?.s || null; },
  enter,
  plan(list) { hooks.plan = list; },
  fakePose(spec) { fake?.setSpec(spec); },
  prompts: POSE_PROMPTS,
  async crowd(id) { return buildPoseCrowd(poseById(id), (await storedFor(id))?.s); },
};
