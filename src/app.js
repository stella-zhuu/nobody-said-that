// nobody said that: a photo booth that sinks.
// Seven prompts, 25 s each. Rarer answers sink the booth deeper; it snaps your
// reaction at every answer and prints your four deepest moments.

import { byId, pickSet, dailySet, diveNo, DIVE_LEN, MAX_DEPTH } from './prompts.js';
import { buildCrowd, judge, verdict, isGibberish, TIERS, ZONES, LANDMARKS, zoneAt, metres, depthOf } from './match.js';
import { renderStrip, makeStamp, snapFrame, doodlePhoto } from './strip.js';
import { Sound } from './sound.js';
import { fakeCamera } from './fakecam.js';

const $ = (s) => document.querySelector(s);
const Q = new URLSearchParams(location.search);
const FAKE = Q.has('fake');
const FAST = Q.has('fast');
const T = {
  answer: Math.max(5, Number(Q.get('secs')) || 25),
  reveal: FAST ? 500 : 1700,
  beat: FAST ? 200 : 620,
  between: FAST ? 300 : 700,
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const touch = matchMedia('(pointer: coarse)').matches;
const TODAY = diveNo();

const video = $('#video');
const input = $('#ans');
let sound = null;
let soundOn = true;
let bw = false;
let state = 'start';
let ids = [];
let lastSet = [];
let label = '';
let mode = 'daily';
let round = 0;
let shots = [];
let depth = 0;
let timer = 0;
let deadline = 0;
let lastSec = 0;
let pendingKey = '';
let stripBlob = null;
let stripUrl = null;
let lastVerdict = null;
const extras = new Map();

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

// what real players have said for a prompt, on top of the starting crowd
function extraFor(id) {
  if (!extras.has(id)) extras.set(id, fetchJSON(`/api/said?p=${encodeURIComponent(id)}`).then((j) => j?.counts || {}));
  return extras.get(id);
}
function tally(id, res, raw) {
  if (FAKE || res.tier === 'nothing' || !res.key) return; // test-camera runs don't teach the crowd
  const body = JSON.stringify({ p: id, k: res.key, l: res.tier === 'nobody' ? raw : res.label });
  fetchJSON('/api/said', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).then(() => extras.delete(id));
}

function cameraTrouble(err) {
  const n = err?.name || '';
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'the camera\'s blocked: allow it (the camera icon in the address bar), then try again';
  if (n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'DevicesNotFoundError') return 'no camera found: plug one in, then try again';
  if (n === 'NotReadableError' || n === 'AbortError' || n === 'TrackStartError') return 'your camera\'s busy in another app: close it, then try again';
  if (n === 'NoMediaDevices') return 'this browser can\'t open a camera here. try safari or chrome';
  return 'the camera didn\'t start. try again?';
}

const pad3 = (n) => String(n).padStart(3, '0');

// ---------- the sea: depth -> how far down the gauge, how dark the water ----------

const frac = (m) => Math.sqrt(Math.min(1, Math.max(0, m / MAX_DEPTH)));

function buildGauge() {
  const track = $('#gTrack');
  track.querySelectorAll('.g-mark').forEach((n) => n.remove());
  const zoneAtD = new Map(ZONES.filter((z) => z.d > 0 && z.d < 10000).map((z) => [z.d, z.name]));
  for (const l of LANDMARKS) {
    if (l.d === 4000) continue; // sits on top of the titanic; the zone name covers it
    const el = document.createElement('div');
    el.className = 'g-mark';
    el.dataset.d = l.d;
    el.style.top = `${frac(l.d) * 100}%`;
    const z = zoneAtD.get(l.d) || (l.d === 3800 ? 'the abyss' : '');
    el.innerHTML = `${z ? '<em></em>' : ''}<i></i><span></span>`;
    if (z) el.querySelector('em').textContent = z;
    el.querySelector('i').textContent = metres(l.d);
    el.querySelector('span').textContent = l.t;
    track.append(el);
  }
}

let shownDepth = 0;
function setDepth(m, animate = true) {
  const from = shownDepth;
  shownDepth = m;
  const f = frac(m);
  $('#gBell').style.top = `${f * 100}%`;
  $('#gCable').style.height = `${f * 100}%`;
  document.querySelectorAll('.g-mark').forEach((el) => el.classList.toggle('passed', Number(el.dataset.d) <= m));
  // the water: pale sea in the top third, deep ink after the midnight zone
  $('#sea .s1').style.opacity = String(Math.min(1, f * 2.4) * 0.85);
  const deep = Math.max(0, (f - 0.42) / 0.58);
  $('#sea .s2').style.opacity = String(deep * 0.92);
  document.body.classList.toggle('deepbg', deep > 0.32);
  $('#depthZone').textContent = zoneAt(m);
  const num = $('#depthNum');
  if (!animate || m === from) {
    num.textContent = metres(m);
    return;
  }
  const d = $('.depth');
  d.classList.remove('drop');
  void d.offsetWidth;
  d.classList.add('drop');
  const t0 = performance.now(), dur = 1200;
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / dur);
    num.textContent = metres(from + (m - from) * (1 - Math.pow(1 - k, 3)));
    if (k < 1) setTimeout(step, 30);
  };
  step();
}

function bubbleUp(k) {
  const box = $('#bubbles');
  const n = 5 + Math.round(k * 12);
  for (let i = 0; i < n; i++) {
    const b = document.createElement('i');
    const s = 6 + Math.random() * 16;
    b.style.cssText = `left:${8 + Math.random() * 84}%;width:${s}px;height:${s}px;animation-delay:${Math.random() * 0.5}s;--dx:${(Math.random() - 0.5) * 50}px`;
    box.append(b);
    setTimeout(() => b.remove(), 2400);
  }
}

// ---------- start screen ----------

const dareIds = (Q.get('set') || '').split(',').filter((id) => byId(id));
let dare = dareIds.length === DIVE_LEN && new Set(dareIds).size === DIVE_LEN
  ? { ids: dareIds, beat: Math.max(0, Math.min(MAX_DEPTH, parseInt(Q.get('beat'), 10) || 0)) }
  : null;
$('#kicker').textContent = `dive no. ${TODAY} · a photo booth that sinks`;
if (dare) {
  $('#dareIn').hidden = false;
  if (dare.beat) $('#dareBeat').textContent = metres(dare.beat);
  else $('#dareIn').textContent = 'you\'ve been dared: same seven prompts as your friend. say what they didn\'t.';
  $('#go').textContent = 'take the dare';
}

async function fontsReady() {
  try {
    await Promise.all([
      document.fonts.load('italic 76px "Instrument Serif"'),
      document.fonts.load('600 54px "Caveat"'),
      document.fonts.load('700 86px "Caveat"'),
      document.fonts.load('28px "Special Elite"'),
      document.fonts.load('500 15px "IBM Plex Mono"'),
    ]);
  } catch {}
  await document.fonts.ready;
}

async function drawSamples() {
  await fontsReady();
  const mk = (prompt, raw, tier, note, pts, mood) => ({ prompt, raw, img: doodlePhoto(mood + prompt.length, mood), res: { tier, note, points: pts, depth: depthOf(pts) } });
  const a = [
    mk('name a christmas movie', 'home alone', 'everyone', 'you and 24% of people', 11, 0),
    mk('name a pizza topping', 'hot honey', 'almost', 'only 9 people said that', 95, 1),
    mk('name something cold', 'my ex', 'rare', '1 in 61 people', 88, 2),
    mk('name a thing you say to a dog', 'good morning sir', 'nobody', 'uncharted waters', 100, 3),
  ];
  const b = [
    mk('name something under your couch', 'a single grape', 'almost', 'only 4 people said that', 98, 2),
    mk('name a breakfast food', 'leftover curry', 'nobody', 'nobody has been this deep', 100, 0),
    mk('name an app on your home screen', 'heygen', 'almost', 'one other person said that', 100, 3),
    mk('name a reason you\'d be late', 'a goose', 'almost', 'only 2 people said that', 99, 1),
  ];
  const v = (shots, extra) => verdict([...shots.map((s) => s.res), ...extra.map((p) => ({ tier: 'rare', points: p, depth: depthOf(p) }))]);
  const put = async (img, shots, extra, no) => {
    const c = renderStrip(shots, v(shots, extra), { no, scale: 0.75, seed: 's' + no, date: new Date(), label: `dive no. ${pad3(no)}` });
    img.src = c.toDataURL('image/jpeg', 0.86);
    await img.decode().catch(() => {});
    img.classList.add('ready');
  };
  await put($('#sampleA'), a, [60, 40, 30], Math.max(1, TODAY - 1));
  await put($('#sampleB'), b, [99, 97, 96], TODAY);
}

function setBW(on) {
  bw = on;
  document.body.classList.toggle('bw', on);
  $('#bwOpt').setAttribute('aria-pressed', String(on));
  $('#bwToggle').setAttribute('aria-pressed', String(on));
}
$('#bwOpt').onclick = () => setBW(!bw);
$('#sndOpt').onclick = () => {
  soundOn = !soundOn;
  if (sound) sound.on = soundOn;
  $('#sndOpt').setAttribute('aria-pressed', String(soundOn));
  $('#sndOpt').textContent = soundOn ? 'sound on' : 'sound off';
};

async function enter(which = dare ? 'dare' : 'daily') {
  const go = $('#go');
  go.disabled = true;
  $('#startNote').textContent = 'waking up the camera…';
  sound ??= new Sound();
  sound.on = soundOn;
  sound.resume();
  try {
    if (!video.srcObject) {
      if (!FAKE && !navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no getUserMedia'), { name: 'NoMediaDevices' });
      video.srcObject = FAKE
        ? fakeCamera(Q.get('fake') === 'portrait')
        : await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
    }
    await video.play();
  } catch (err) {
    console.warn('camera did not start', err);
    $('#startNote').textContent = cameraTrouble(err);
    go.disabled = false;
    return;
  }
  $('#startNote').textContent = '';
  go.disabled = false;
  await fontsReady();
  show('booth');
  if (which === 'dare' && dare) start(dare.ids, 'dare', 'dare dive');
  else if (which === 'random') start(pickSet(lastSet), 'random', 'free dive');
  else start(dailySet(), 'daily', `dive no. ${pad3(TODAY)}`);
}
$('#go').onclick = () => enter();
$('#goRandom').onclick = () => enter('random');

// ---------- the booth ----------

function start(set, m, lbl) {
  ids = set;
  lastSet = set;
  mode = m;
  label = lbl;
  round = 0;
  shots = [];
  depth = 0;
  $('#diveLabel').textContent = lbl;
  $('#gThumbs').replaceChildren();
  buildGauge();
  setDepth(0, false);
  ids.forEach(extraFor);
  nextPrompt();
}

function nextPrompt() {
  const p = byId(ids[round]);
  const card = $('#card');
  $('#pnum').textContent = `prompt ${round + 1} of ${ids.length}`;
  $('#ptext').textContent = p.text;
  card.classList.remove('in', 'hurry');
  void card.offsetWidth;
  card.classList.add('in');
  $('#crowd').replaceChildren();
  $('#stampwrap').replaceChildren();
  hint(round === 0 ? 'the rarer the answer, the deeper you sink' : ['', 'go weirder', 'nobody likes the obvious one', 'think sideways', 'deeper', 'nearly there', 'last one. make it count'][round] || '');
  input.value = '';
  input.disabled = false;
  pendingKey = '';
  $('#send').textContent = 'say it';
  $('#send').disabled = false;
  if (!touch) input.focus();
  deadline = performance.now() + T.answer * 1000;
  lastSec = 0;
  state = 'answer';
  clearInterval(timer);
  timer = setInterval(tick, 100);
  tick();
}

function tick() {
  if (state !== 'answer') return clearInterval(timer);
  const left = Math.max(0, deadline - performance.now());
  $('#tbar').style.transform = `scaleX(${left / (T.answer * 1000)})`;
  const s = Math.ceil(left / 1000);
  $('#secs').textContent = s;
  $('#card').classList.toggle('hurry', s <= 5);
  if (s <= 5 && s > 0 && s !== lastSec) sound?.tick();
  lastSec = s;
  if (left <= 0) submit(input.value, true);
}

$('#form').onsubmit = (e) => {
  e.preventDefault();
  submit(input.value);
};
input.addEventListener('input', () => {
  if (pendingKey) {
    pendingKey = '';
    $('#send').textContent = 'say it';
  }
});

function showStamp(res) {
  const c = makeStamp(res.tier, res.note, 2.4, res.note + res.tier);
  const cam = $('#cam');
  const k = Math.min(1.3, (cam.clientWidth * 0.78) / c.size.w);
  c.style.width = `${c.size.w * k}px`;
  c.classList.add('slam');
  $('#stampwrap').replaceChildren(c);
  setTimeout(() => {
    cam.classList.remove('shake');
    void cam.offsetWidth;
    cam.classList.add('shake');
  }, 220);
  return c;
}

function showCrowd(crowd, res, raw) {
  const el = $('#crowd');
  const lbl = document.createElement('span');
  lbl.className = 'lbl';
  lbl.textContent = 'what everyone said';
  const kids = [lbl];
  const top = crowd.answers.slice(0, 3);
  const pct = (n) => {
    const p = (n / crowd.total) * 100;
    return p < 1 ? '<1%' : `${Math.round(p)}%`;
  };
  const chip = (text, val, you, delay) => {
    const c = document.createElement('span');
    c.className = 'c' + (you ? ' you' : '');
    c.style.animationDelay = `${delay}ms`;
    c.innerHTML = '<span></span> <b></b>';
    c.firstChild.textContent = text;
    c.lastChild.textContent = val;
    return c;
  };
  top.forEach((a, i) => kids.push(chip(res.matched === a ? `you + ${a.label}` : a.label, pct(a.n), res.matched === a, i * 90)));
  if (!top.includes(res.matched) && res.tier !== 'nothing') {
    kids.push(chip(`you: ${raw}`, res.tier === 'nobody' ? 'uncharted' : pct(res.n), true, 270));
  }
  el.replaceChildren(...kids);
}

async function countdown() {
  $('#react').classList.add('on');
  const count = $('#count');
  for (const n of [3, 2, 1]) {
    count.innerHTML = `<span>${n}</span>`;
    sound?.beep(n === 1);
    await sleep(T.beat);
  }
  count.replaceChildren();
  $('#react').classList.remove('on');
}

function pinThumb(img, at) {
  const t = document.createElement('canvas');
  t.width = 160;
  t.height = 128;
  t.getContext('2d').drawImage(img, 0, 0, 160, 128);
  const el = document.createElement('img');
  el.src = t.toDataURL('image/jpeg', 0.7);
  el.alt = '';
  el.style.top = `${frac(at) * 100}%`;
  $('#gThumbs').append(el);
}

function nope(msg) {
  const f = $('#form');
  f.classList.remove('nope');
  void f.offsetWidth;
  f.classList.add('nope');
  hint(msg, true);
  if (!touch) input.focus();
}

async function submit(raw, timeUp = false) {
  if (state !== 'answer') return;
  raw = String(raw || '').trim().slice(0, 40);
  if (!raw && !timeUp) return nope('type something first (or wait it out)');
  if (raw && isGibberish(raw)) {
    if (!timeUp) return nope('hmm, that\'s not a real answer. try again');
    raw = '';
  }
  const p = byId(ids[round]);
  state = 'judging';
  const crowd = buildCrowd(p, await extraFor(p.id));
  const res = judge(crowd, raw);
  // the answer check: an unknown answer bounces once; say it again to keep it
  if (res.tier === 'nobody' && !timeUp && pendingKey !== res.key) {
    pendingKey = res.key;
    state = 'answer';
    $('#send').textContent = 'keep it';
    return nope(`no match for "${raw}". try another, or keep it to go uncharted`);
  }
  state = 'reveal';
  clearInterval(timer);
  input.blur();
  input.disabled = true;
  $('#send').disabled = true;
  $('#send').textContent = 'say it';
  tally(p.id, res, raw);

  const st = showStamp(res);
  showCrowd(crowd, res, raw);
  sound?.stamp();
  if (res.tier === 'nobody') sound?.sparkle();
  if (res.tier === 'everyone') sound?.womp();
  sound?.bubbles(res.depth / 1562);
  bubbleUp(res.depth / 1562);
  const sink = $('#sink');
  sink.textContent = res.depth ? `↓ ${metres(res.depth)}` : 'didn\'t sink';
  sink.classList.remove('on');
  void sink.offsetWidth;
  sink.classList.add('on');
  depth += res.depth;
  setDepth(depth);
  hint(res.tier === 'nothing' ? 'time\'s up. smile anyway' : `sank ${metres(res.depth)}`, res.tier === 'nobody' || res.tier === 'almost');
  await sleep(T.reveal);

  st.classList.remove('slam');
  st.classList.add('parked');
  await countdown();
  const img = snapFrame(video);
  const flash = $('#flash');
  flash.classList.remove('go');
  void flash.offsetWidth;
  flash.classList.add('go');
  sound?.shutter();
  const t0 = crowd.answers[0];
  const tp = (t0.n / crowd.total) * 100;
  shots.push({ i: round, id: p.id, prompt: p.text, raw, res, img, at: depth, top: { label: t0.label, pct: tp < 1 ? '<1%' : `${Math.round(tp)}%` } });
  pinThumb(img, depth);
  await sleep(T.between);

  round++;
  if (round < ids.length) nextPrompt();
  else printStrip();
}

// ---------- the print ----------

const deepest = () => shots.slice().sort((a, b) => b.res.depth - a.res.depth || a.i - b.i).slice(0, 4).sort((a, b) => a.i - b.i);

async function renderCurrent() {
  await fontsReady();
  const c = renderStrip(deepest(), lastVerdict, { bw, no: mode === 'daily' ? TODAY : 0, label, date: new Date(), seed: ids.join(), of: shots.length });
  stripBlob = await new Promise((r) => c.toBlob(r, 'image/png'));
  if (stripUrl) URL.revokeObjectURL(stripUrl);
  stripUrl = URL.createObjectURL(stripBlob);
  const img = $('#stripImg');
  img.src = stripUrl;
  await img.decode().catch(() => {});
  return c;
}

async function printStrip() {
  state = 'print';
  lastVerdict = verdict(shots.map((s) => s.res));
  const v = lastVerdict;
  await renderCurrent();
  show('print');
  const out = $('#stripOut');
  out.classList.remove('printing', 'done');
  $('#after').classList.remove('on');
  void out.offsetWidth;
  out.classList.add('printing');
  sound?.printer(3);
  if (v.edition === 'trench') setTimeout(() => sound?.sparkle(), 2900);

  $('#vkicker').textContent = `${label} · ${v.edition === 'trench' ? '★ trench edition' : v.edition === 'deep' ? 'deep water edition' : 'you reached'}`;
  $('#vtitle').textContent = metres(v.depth);
  $('#vsub').textContent = `${v.title} · ${v.sub}`;
  const dOut = $('#dareOut');
  if (mode === 'dare' && dare && !dare.beat) {
    dOut.textContent = 'now send yours back to them.';
    dOut.hidden = false;
  } else if (mode === 'dare' && dare) {
    const d = v.depth - dare.beat;
    dOut.textContent = d > 0 ? `you sank ${metres(d)} deeper than your friend. tell them.` : d === 0 ? 'exactly as deep as your friend. suspicious.' : `your friend went ${metres(-d)} deeper. rematch?`;
    dOut.hidden = false;
  } else dOut.hidden = true;

  const onStrip = new Set(deepest().map((s) => s.i));
  $('#breakdown').replaceChildren(...shots.map((s) => {
    const li = document.createElement('li');
    li.innerHTML = '<span class="q"></span><span class="a"></span><span class="t"></span><span class="m"></span>';
    li.querySelector('.q').textContent = `${s.prompt}${onStrip.has(s.i) ? ' · on the strip' : ''}`;
    li.querySelector('.a').textContent = s.res.tier === 'nothing' ? '…' : s.raw;
    const t = li.querySelector('.t');
    t.textContent = TIERS[s.res.tier].word;
    t.classList.toggle('gold', s.res.tier === 'nobody');
    const most = s.top && s.top.label !== s.res.label ? ` · most said ${s.top.label} (${s.top.pct})` : '';
    li.querySelector('.m').textContent = `↓ ${metres(s.res.depth)} · ${s.res.note}${most}`;
    return li;
  }));
  $('#share').hidden = !(navigator.canShare && navigator.canShare({ files: [new File([stripBlob], 'strip.png', { type: 'image/png' })] }));
  setTimeout(() => {
    out.classList.add('done');
    $('#after').classList.add('on');
  }, 3000);
  if (mode === 'dare') dare = null;
}

const fileName = () => `nobody-said-that-${label.replace(/[^a-z0-9]+/gi, '-')}.png`;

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
    await navigator.share({ files: [new File([stripBlob], fileName(), { type: 'image/png' })], title: 'nobody said that' });
  } catch {}
};
$('#dare').onclick = async () => {
  const url = `${location.origin}${location.pathname}?set=${ids.join(',')}&beat=${lastVerdict.depth}`;
  const text = `i sank to ${metres(lastVerdict.depth)} in the nobody said that booth. go deeper:`;
  if (touch && navigator.share) {
    try { await navigator.share({ text, url }); } catch {}
    return;
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast('link copied. send it to the friend who always says the obvious thing');
  } catch {
    toast(url, 6000);
  }
};
$('#again').onclick = () => {
  show('booth');
  start(pickSet(lastSet), 'random', 'free dive');
};
$('#bwToggle').onclick = async () => {
  setBW(!bw);
  await renderCurrent();
};

addEventListener('keydown', (e) => {
  if (state === 'print' && e.key === 'Enter' && document.activeElement === document.body) $('#again').click();
});

drawSamples();

// test hooks (also handy in the console)
window.__nst = {
  get state() { return state; },
  get ids() { return ids; },
  get shots() { return shots; },
  get depth() { return depth; },
  get verdict() { return lastVerdict; },
  answer(text, timeUp = false) { input.value = text; return submit(text, timeUp); },
  enter,
  async crowd(id) { return buildCrowd(byId(id), await extraFor(id)); },
};
