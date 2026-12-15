// Matching a typed answer against the crowd, and scoring how rare it was.
// Pure functions, no DOM, so they run under `node --test`.

import { MAX_DEPTH, DIVE_LEN } from './prompts.js';

const STOP = new Set(['a', 'an', 'the', 'and', 'of', 'to', 'in', 'on', 'with', 'my', 'your', 'some', 'his', 'her',
  'their', 'our', 'for', 'at', 'like', 'um', 'uh', 'just', 'its', 'is', 'it', 'i', 'im', 'ur']);

export function norm(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function sing(w) {
  if (w.length <= 3) return w;
  if (/ies$/.test(w) && w.length > 4) return w.slice(0, -3) + 'y';
  if (/(ss|us|is)$/.test(w)) return w;
  if (/(ches|shes|xes|sses|zes)$/.test(w)) return w.slice(0, -2);
  if (/s$/.test(w)) return w.slice(0, -1);
  return w;
}

export function tokens(s) {
  return norm(s).split(' ').filter((t) => t && !STOP.has(t)).map(sing);
}
export const keyOf = (s) => tokens(s).join(' ');
const setKey = (k) => k.split(' ').sort().join(' ');

export function lev(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}
const slack = (k) => (k.length >= 9 ? 2 : k.length >= 5 ? 1 : 0);

// keyboard mashing, one letter, no vowels... we still allow short real words
export function isGibberish(raw) {
  const n = norm(raw);
  if (!n) return false; // empty is "said nothing", not gibberish
  if (!/[a-z0-9]/.test(n)) return true;
  const letters = n.replace(/[^a-z]/g, '');
  if (/(.)\1{3,}/.test(letters)) return true;
  if (letters.length >= 4 && !/[aeiouy]/.test(letters)) return true;
  if (/(asdf|qwer|zxcv|hjkl|sdfg|wert|xcvb|uiop|ghjk|fghj)/.test(letters)) return true;
  if (!keyOf(raw)) return true; // only filler words ("the", "um")
  return false;
}

// The crowd for one prompt: the seed answers (with counts) plus whatever real
// players have added, fetched from the server as { key: { n, l } }.
export function buildCrowd(prompt, extra = {}) {
  const sumW = prompt.a.reduce((s, a) => s + a[1], 0);
  const answers = prompt.a.map(([label, w, aliases]) => {
    const keys = new Set([keyOf(label), ...String(aliases || '').split(',').map(keyOf)].filter(Boolean));
    return { label, key: keyOf(label), keys, n: Math.max(1, Math.round((w / sumW) * prompt.crowd)) };
  });
  const byKey = new Map();
  for (const a of answers) for (const k of a.keys) if (!byKey.has(k)) byKey.set(k, a);
  for (const [k, v] of Object.entries(extra || {})) {
    const n = Math.max(0, Math.floor(Number(v?.n) || 0));
    if (!n || !k) continue;
    const hit = byKey.get(k);
    if (hit) hit.n += n;
    else {
      const a = { label: String(v.l || k).slice(0, 48), key: k, keys: new Set([k]), n, extra: true };
      answers.push(a);
      byKey.set(k, a);
    }
  }
  const total = answers.reduce((s, a) => s + a.n, 0);
  answers.sort((a, b) => b.n - a.n);
  return { prompt, answers, byKey, total };
}

export function findAnswer(crowd, raw) {
  const k = keyOf(raw);
  if (!k) return null;
  if (crowd.byKey.has(k)) return crowd.byKey.get(k);
  const sk = setKey(k);
  let best = null, bestD = Infinity;
  for (const a of crowd.answers) {
    for (const ak of a.keys) {
      if (setKey(ak) === sk) return a;
      const d = lev(k, ak);
      const allow = Math.min(slack(k), slack(ak));
      if (d <= allow && (d < bestD || (d === bestD && a.n > best.n))) { best = a; bestD = d; }
    }
  }
  if (best) return best;
  // "a big pepperoni" -> pepperoni: every word of a known answer is in what you typed
  const mine = new Set(k.split(' '));
  if (mine.size > 5) return null;
  let cont = null;
  for (const a of crowd.answers) {
    for (const ak of a.keys) {
      const parts = ak.split(' ');
      if (ak.length < 4 || parts.length >= mine.size) continue;
      if (parts.every((p) => mine.has(p)) && (!cont || parts.length > cont.len || (parts.length === cont.len && a.n > cont.a.n))) {
        cont = { a, len: parts.length };
      }
    }
  }
  return cont?.a ?? null;
}

export const TIERS = {
  everyone: { word: 'everyone said that' },
  few: { word: 'a few of you' },
  rare: { word: 'rare' },
  almost: { word: 'almost nobody' },
  nobody: { word: 'nobody said that', gold: true },
  nothing: { word: 'said nothing' },
};

export const points = (share) => Math.round(100 * Math.pow(1 - Math.min(1, Math.max(0, share)), 8));
// each answer can sink you up to 1/7 of the way to the trench floor
export const PER_ANSWER = Math.floor(MAX_DEPTH / DIVE_LEN);
export const depthOf = (pts) => Math.round(Math.pow(pts / 100, 2) * PER_ANSWER); // rare answers sink much faster
export const metres = (m) => `${Math.round(m).toLocaleString('en-GB')} m`;

// real ocean facts for the gauge and the strip (our own words)
export const ZONES = [
  { d: 0, name: 'the surface' },
  { d: 200, name: 'the twilight zone' },
  { d: 1000, name: 'the midnight zone' },
  { d: 4000, name: 'the abyss' },
  { d: 6000, name: 'the hadal zone' },
  { d: 10900, name: 'the trench floor' },
];
export const LANDMARKS = [
  { d: 40, t: 'most scuba divers stop here' },
  { d: 200, t: 'the sunlight gives up' },
  { d: 1000, t: 'pitch black from here on' },
  { d: 1280, t: "a leatherback turtle's deepest dive" },
  { d: 2992, t: 'record dive by a beaked whale' },
  { d: 3800, t: 'the titanic lies here' },
  { d: 4000, t: 'the abyss begins' },
  { d: 6000, t: 'only trenches go deeper' },
  { d: 8336, t: 'deepest fish ever filmed' },
  { d: 10935, t: 'the very bottom of the sea' },
];
export const zoneAt = (m) => ZONES.filter((z) => m >= z.d).at(-1).name;

const pct = (share) => {
  const p = share * 100;
  return p < 1 ? '<1' : p < 10 ? p.toFixed(0) : Math.round(p).toString();
};

// The verdict on one answer: tier, points, the note under the stamp.
export function judge(crowd, raw, rand = Math.random) {
  const text = String(raw ?? '').trim();
  if (!keyOf(text)) {
    return { tier: 'nothing', points: 0, depth: 0, share: 0, n: 0, total: crowd.total, label: '', key: '', note: 'froze. iconic.' };
  }
  const hit = findAnswer(crowd, text);
  if (!hit) {
    const firsts = ['uncharted waters', "you're the first one down here", 'a whole new answer', 'nobody has been this deep'];
    return { tier: 'nobody', points: 100, depth: depthOf(100), share: 0, n: 0, total: crowd.total, label: text, key: keyOf(text), uncharted: true, note: firsts[Math.floor(rand() * firsts.length)] };
  }
  const share = hit.n / crowd.total;
  let tier, note;
  if (share >= 0.12) { tier = 'everyone'; note = `you and ${pct(share)}% of people`; }
  else if (share >= 0.04) { tier = 'few'; note = `${pct(share)}% said that`; }
  else if (share >= 0.01) { tier = 'rare'; note = `1 in ${Math.round(crowd.total / hit.n)} people`; }
  else { tier = 'almost'; note = hit.n === 1 ? 'one other person said that' : `only ${hit.n} people said that`; }
  const pts = points(share);
  return { tier, points: pts, depth: depthOf(pts), share, n: hit.n, total: crowd.total, label: hit.label, key: hit.key, matched: hit, note };
}

// the whole dive: how deep you got
export function verdict(results) {
  const depth = results.reduce((s, r) => s + (r?.depth || 0), 0);
  const zone = zoneAt(depth);
  const out = (title, sub, edition) => ({ depth, max: MAX_DEPTH, zone, title, sub, edition, score: depth });
  if (results.every((r) => r.tier === 'nothing')) return out('speechless', 'seven photos, zero words', 'shallow');
  if (results.every((r) => r.tier === 'everyone' || r.tier === 'nothing')) return out('barely got wet', 'send this to the friend who says the obvious thing', 'shallow');
  if (depth >= 10500) return out('the trench floor', 'one of one. nobody gets down here', 'trench');
  if (depth >= 8000) return out('hadal zone', 'nobody has been this deep', 'trench');
  if (depth >= 6000) return out('hadal zone', 'properly unhinged', 'deep');
  if (depth >= 4000) return out('the abyss', 'a little bit unhinged', 'deep');
  if (depth >= 1000) return out('midnight zone', 'it\'s getting dark down here', 'shallow');
  if (depth >= 200) return out('twilight zone', 'dipped a toe in', 'shallow');
  return out('barely got wet', 'send this to the friend who says the obvious thing', 'shallow');
}
