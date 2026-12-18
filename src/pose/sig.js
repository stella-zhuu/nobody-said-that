// Pose signatures: body landmarks -> a short vector, and how rare that pose is
// against everyone else who struck one for the same prompt.
// Pure maths, no DOM, so node tests can load it.

export const SHOOT_LEN = 4;
export const PER_POSE = 1000;
export const MAX_DEPTH = SHOOT_LEN * PER_POSE;
export const R = 0.62; // two poses closer than this count as the same pose
const MIN_LIVE_POSES = 20;
const SCATTER = 24; // the odd poses people try that aren't in the starting guesses
// people who barely pose, whatever the prompt (added unless the prompt already has them)
const NOT_REALLY_POSING = [['arms by your sides', 10, 'down', 'down'], ['hands together in front', 8, 'clasp', 'clasp']];

// MediaPipe pose landmark indices
const NOSE = 0, EYE_L = 2, EYE_R = 5, EAR_L = 7, EAR_R = 8, MOUTH_L = 9, MOUTH_R = 10;
const SH_L = 11, SH_R = 12, EL_L = 13, EL_R = 14, WR_L = 15, WR_R = 16, HIP_L = 23, HIP_R = 24;

// Arm shapes in body units: x away from the body (the shoulder joint sits at x 0.5),
// y down, 1 unit = shoulder width, origin = the middle of the shoulders.
// e = elbow, h = wrist.
export const ARMS = {
  down:   { e: [0.62, 0.95], h: [0.66, 1.85] },
  hip:    { e: [1.05, 0.70], h: [0.55, 1.25] },
  up:     { e: [0.62, -0.90], h: [0.58, -1.85] },
  v:      { e: [1.00, -0.68], h: [1.50, -1.42] },
  out:    { e: [1.45, 0.00], h: [2.35, 0.02] },
  flex:   { e: [1.40, 0.02], h: [1.32, -0.85] },
  wave:   { e: [1.30, 0.28], h: [1.75, -0.62] },
  cheek:  { e: [0.72, 0.60], h: [0.30, -0.78] },
  chin:   { e: [0.28, 0.78], h: [0.06, -0.50] },
  mouth:  { e: [0.45, 0.62], h: [0.06, -0.62] },
  brow:   { e: [0.62, 0.32], h: [0.12, -1.05] },
  head:   { e: [1.05, -0.75], h: [0.36, -1.36] },
  heart:  { e: [0.95, -0.72], h: [0.10, -1.62] },
  peace:  { e: [0.78, 0.45], h: [0.58, -0.62] },
  salute: { e: [1.08, -0.22], h: [0.38, -0.88] },
  ear:    { e: [1.02, 0.10], h: [0.70, -0.92] },
  point:  { e: [0.72, 0.48], h: [0.48, 0.12] },
  side:   { e: [1.40, 0.10], h: [2.20, -0.25] },
  pray:   { e: [0.66, 0.76], h: [0.06, 0.38] },
  cross:  { e: [0.66, 0.86], h: [-0.24, 0.74] },
  chest:  { e: [0.60, 0.82], h: [-0.08, 0.36] },
  shrug:  { e: [1.02, 0.66], h: [1.42, 0.24] },
  fist:   { e: [0.76, 0.66], h: [0.62, 0.04] },
  thumbs: { e: [0.80, 0.70], h: [0.95, 0.20] },
  clasp:  { e: [0.66, 0.92], h: [0.14, 1.20] },
};

// vector: [A elbow x,y, A wrist x,y, B elbow x,y, B wrist x,y, head tilt, lean, head x]
// A = the arm on the landmark-11 side, B = the other. Mirror swaps them.
export const DIM = 11;
const WT = [0.55, 0.55, 1, 1, 0.55, 0.55, 1, 1, 1.6, 1.6, 0.9];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const mirror = (v) => [v[4], v[5], v[6], v[7], v[0], v[1], v[2], v[3], -v[8], -v[9], -v[10]];
function d2(a, b) {
  let s = 0;
  for (let i = 0; i < DIM; i++) {
    const d = a[i] - b[i];
    s += WT[i] * d * d;
  }
  return s;
}
// the same pose struck with the other arm counts as the same pose
export const dist = (a, b) => Math.sqrt(Math.min(d2(a, b), d2(a, mirror(b))));

export function specToVec({ a = 'down', b = 'down', tilt = 0, lean = 0, hx = 0 } = {}) {
  const A = ARMS[a] || ARMS.down, B = ARMS[b] || ARMS.down;
  return [...A.e, ...A.h, ...B.e, ...B.h, tilt, lean, hx];
}

// Landmarks (normalised 0..1 like MediaPipe's, in the raw camera frame, not mirrored)
// for a body striking `spec`. Used by the test camera and to draw sample photos.
export function specToLandmarks(spec = {}, { vw = 1280, vh = 720, cx = 0.5, cy = 0.6, w = Math.min(vw, vh) * 0.38 } = {}) {
  const { a = 'down', b = 'down', tilt = 0, lean = 0, hx = 0 } = spec;
  const A = ARMS[a] || ARMS.down, B = ARMS[b] || ARMS.down;
  const S = { x: cx * vw, y: cy * vh };
  const ux = { x: Math.cos(lean), y: Math.sin(lean) }, uy = { x: -ux.y, y: ux.x };
  const at = (bx, by) => ({ x: S.x + w * (bx * ux.x + by * uy.x), y: S.y + w * (bx * ux.y + by * uy.y) });
  const hc = { x: hx, y: -1.02 };
  const head = (dx, dy) => at(hc.x + dx * Math.cos(tilt) - dy * Math.sin(tilt), hc.y + dx * Math.sin(tilt) + dy * Math.cos(tilt));
  const pts = Array.from({ length: 33 }, () => at(0, 1.2));
  pts[NOSE] = head(0, 0.1);
  pts[EYE_L] = head(0.16, -0.04);
  pts[EYE_R] = head(-0.16, -0.04);
  pts[1] = head(0.1, -0.04); pts[3] = head(0.22, -0.04);
  pts[4] = head(-0.1, -0.04); pts[6] = head(-0.22, -0.04);
  pts[EAR_L] = head(0.32, 0.02);
  pts[EAR_R] = head(-0.32, 0.02);
  pts[MOUTH_L] = head(0.08, 0.24);
  pts[MOUTH_R] = head(-0.08, 0.24);
  pts[SH_L] = at(0.5, 0);
  pts[SH_R] = at(-0.5, 0);
  pts[EL_L] = at(A.e[0], A.e[1]);
  pts[WR_L] = at(A.h[0], A.h[1]);
  pts[EL_R] = at(-B.e[0], B.e[1]);
  pts[WR_R] = at(-B.h[0], B.h[1]);
  // hands: a little past the wrist, along the forearm
  const hand = (el, wr) => ({ x: wr.x + (wr.x - el.x) * 0.22, y: wr.y + (wr.y - el.y) * 0.22 });
  for (const i of [17, 19, 21]) pts[i] = hand(pts[EL_L], pts[WR_L]);
  for (const i of [18, 20, 22]) pts[i] = hand(pts[EL_R], pts[WR_R]);
  pts[HIP_L] = at(0.38, 2.3);
  pts[HIP_R] = at(-0.38, 2.3);
  for (let i = 25; i < 33; i++) pts[i] = at(i % 2 ? 0.38 : -0.38, 3.4);
  return pts.map((p) => {
    const inside = p.x >= 0 && p.x <= vw && p.y >= 0 && p.y <= vh;
    return { x: p.x / vw, y: p.y / vh, z: 0, visibility: inside ? 0.98 : 0.2 };
  });
}

// Landmarks -> vector, or null when there's no clear body (no shoulders, too far away).
// vw/vh: the camera frame size, so x and y are in the same units.
export function signature(lm, vw = 1, vh = 1) {
  if (!lm || lm.length < 17) return null;
  const P = (i) => ({ x: lm[i].x * vw, y: lm[i].y * vh, v: lm[i].visibility ?? 1 });
  const seen = (p, min = 0.35) => p.v >= min && p.x >= -0.02 * vw && p.x <= 1.02 * vw && p.y >= -0.02 * vh && p.y <= 1.02 * vh;
  const sa = P(SH_L), sb = P(SH_R);
  if (!seen(sa, 0.5) || !seen(sb, 0.5)) return null;
  const w = Math.hypot(sa.x - sb.x, sa.y - sb.y);
  if (w < 0.07 * Math.min(vw, vh)) return null;
  const S = { x: (sa.x + sb.x) / 2, y: (sa.y + sb.y) / 2 };
  const ux = { x: (sa.x - sb.x) / w, y: (sa.y - sb.y) / w }, uy = { x: -ux.y, y: ux.x };
  const body = (p) => {
    const rx = (p.x - S.x) / w, ry = (p.y - S.y) / w;
    return [rx * ux.x + ry * ux.y, rx * uy.x + ry * uy.y];
  };
  // MediaPipe still guesses joints just outside the frame; use those guesses when they're near
  const placed = (p) => p.v >= 0.35 || (p.x > -0.6 * vw && p.x < 1.6 * vw && p.y > -0.6 * vh && p.y < 1.6 * vh && (p.x < 0 || p.x > vw || p.y < 0 || p.y > vh));
  const arm = (ei, hi, side) => {
    const e = P(ei), h = P(hi);
    let E = placed(e) ? body(e) : null;
    let H = placed(h) ? body(h) : null;
    if (E) E = [E[0] * side, E[1]];
    if (H) H = [H[0] * side, H[1]];
    if (!E) return [...ARMS.down.e, ...ARMS.down.h];
    // wrist out of frame: carry the upper arm on, straight
    if (!H) H = [E[0] + (E[0] - 0.5), E[1] + E[1]];
    return [E[0], E[1], H[0], H[1]].map((v) => clamp(v, -3, 3));
  };
  const lean = Math.atan2(sa.y - sb.y, sa.x - sb.x);
  let tilt = 0;
  const ea = P(EYE_L), eb = P(EYE_R), ra = P(EAR_L), rb = P(EAR_R);
  const ang = (p, q) => {
    let t = Math.atan2(p.y - q.y, p.x - q.x) - lean;
    while (t > Math.PI) t -= 2 * Math.PI;
    while (t < -Math.PI) t += 2 * Math.PI;
    return t;
  };
  if (seen(ea, 0.5) && seen(eb, 0.5)) tilt = ang(ea, eb);
  else if (seen(ra, 0.5) && seen(rb, 0.5)) tilt = ang(ra, rb);
  const n = P(NOSE);
  const hx = seen(n, 0.5) ? body(n)[0] : 0;
  return [...arm(EL_L, WR_L, 1), ...arm(EL_R, WR_R, -1), clamp(tilt, -0.8, 0.8), clamp(lean, -0.6, 0.6), clamp(hx, -1.2, 1.2)];
}

// a steadier signature: the middle value of each number over the last few frames
export function medianSig(list) {
  const ok = list.filter(Boolean);
  if (!ok.length) return null;
  return Array.from({ length: DIM }, (_, i) => {
    const v = ok.map((s) => s[i]).sort((a, b) => a - b);
    const m = v.length >> 1;
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  });
}

// what gets stored: small whole numbers, nothing about the photo
export const pack = (v) => v.map((x) => clamp(Math.round(x * 10), -40, 40));
export const unpack = (q) => q.map((n) => n / 10);
export const okPacked = (q) => Array.isArray(q) && q.length === DIM && q.every((n) => Number.isInteger(n) && n >= -40 && n <= 40);

// ---------- the crowd ----------

export function rng(seed) {
  let h = 2166136261 >>> 0;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const JIT = [0.12, 0.12, 0.16, 0.16, 0.12, 0.12, 0.16, 0.16, 0.08, 0.04, 0.1];
const jitter = (v, r) => v.map((x, i) => x + (r() + r() - 1) * JIT[i]);

// prompt.c: [label, people, armA, armB, {tilt, lean, hx}?]
export function buildPoseCrowd(prompt, stored = []) {
  const r = rng('crowd:' + prompt.id);
  const arche = [];
  const pts = [];
  for (const [label, n, a, b, mods = {}] of prompt.c) {
    const vec = specToVec({ a, b, ...mods });
    arche.push({ label, n, vec });
    for (let i = 0; i < n; i++) pts.push(jitter(vec, r));
  }
  const rg = rng('generic:' + prompt.id);
  for (const [label, n, a, b] of NOT_REALLY_POSING) {
    const vec = specToVec({ a, b });
    if (arche.some((x) => dist(x.vec, vec) < R)) continue;
    arche.push({ label, n, vec });
    for (let i = 0; i < n; i++) pts.push(jitter(vec, rg));
  }
  const rs = rng('scatter:' + prompt.id);
  const keys = Object.keys(ARMS);
  for (let i = 0; i < SCATTER; i++) {
    const spec = { a: keys[Math.floor(rs() * keys.length)], b: keys[Math.floor(rs() * keys.length)], tilt: (rs() - 0.5) * 0.6 };
    pts.push(jitter(specToVec(spec), rs));
  }
  const live = stored.filter(okPacked).map(unpack);
  const seeded = live.length < MIN_LIVE_POSES;
  const included = seeded ? pts.concat(live) : live;
  return { id: prompt.id, arche, pts: included, n: included.length, live: live.length, seeded };
}

export const POSE_TIERS = {
  everyone: { word: 'Plankton', color: '#b5d2ed', ink: '#0e2a4a' },
  few:      { word: 'Schooler', color: '#70dedb', ink: '#08332c' },
  rare:     { word: 'Rare', color: '#ff7a59', ink: '#35140e' },
  almost:   { word: 'Deep Cut', color: '#c3a2ff', ink: '#241047' },
  nobody:   { word: 'Krillion', color: '#ffe394', ink: '#3a2a00' },
  nothing:  { word: 'No Show', color: '#a9b4c2', ink: '#1d2633' },
};

export const TIER_POINTS = Object.freeze({ everyone: 10, few: 30, rare: 60, almost: 85, nobody: 100, nothing: 0 });
const tierFor = (near, share) => near === 0 ? 'nobody' : share >= .2 ? 'everyone' : share >= .07 ? 'few' : share >= .02 ? 'rare' : 'almost';
export const depthOf = (points) => points * 10;
const depthFor = (near, share) => depthOf(TIER_POINTS[tierFor(near, share)]);
export const metres = (m) => `${Math.round(m).toLocaleString('en-GB')} m`;

export function judgePose(crowd, vec) {
  if (!vec) return { tier: 'nothing', share: 0, near: 0, label: '', note: 'the booth couldn\'t see you', points: 0, depth: 0 };
  let near = 0;
  for (const p of crowd.pts) if (dist(vec, p) < R) near++;
  const share = crowd.n ? near / crowd.n : 0;
  let best = null, bd = Infinity;
  for (const a of crowd.arche) {
    const d = dist(vec, a.vec);
    if (d < bd) { bd = d; best = a; }
  }
  const tier = tierFor(near, share);
  const label = tier !== 'nobody' && best && bd < R ? best.label : '';
  const pct = Math.round(share * 100);
  const note = near === 0 ? 'no matching poses'
    : crowd.seeded ? `${near} similar in the demo crowd`
    : `${near} of ${crowd.n} poses matched${pct ? ` · ${pct}%` : ''}`;
  const points = TIER_POINTS[tier];
  return { tier, share, near, label, note, points, depth: depthOf(points), vec };
}

// How deep every pose in the crowd sank (its own rarity against all the others),
// so a new pose can be indexed: "deeper than 87% of 1,388 poses". Cached on the crowd.
export function crowdDepths(crowd) {
  if (crowd.depths) return crowd.depths;
  const n = crowd.n, pts = crowd.pts;
  const mir = pts.map(mirror);
  const near = new Int32Array(n);
  const R2 = R * R;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    for (let j = i + 1; j < n; j++) {
      if (d2(a, pts[j]) < R2 || d2(a, mir[j]) < R2) { near[i]++; near[j]++; }
    }
  }
  crowd.depths = Array.from(near, (k) => depthFor(k, k / Math.max(1, n - 1)));
  return crowd.depths;
}

// where a judged pose sits among everyone's: share of poses that sank less deep
export function indexPose(crowd, res) {
  const depths = crowdDepths(crowd);
  let shallower = 0;
  for (const d of depths) if (d < res.depth) shallower++;
  return { of: crowd.n, deeperThan: crowd.n ? shallower / crowd.n : 0, seeded: crowd.seeded };
}
export function indexLine(ix, scope = ix.seeded ? 'demo' : '') {
  const poses = scope ? `${scope} poses` : 'poses';
  return `deeper than ${Math.floor(ix.deeperThan * 100)}% of ${ix.of.toLocaleString('en-GB')} ${poses}`;
}

export function indexFromHistogram(histogram, depth) {
  let of = 0, shallower = 0;
  for (const [m, count] of histogram) {
    of += count;
    if (m < depth) shallower += count;
  }
  return of ? { of, deeperThan: shallower / of } : null;
}

// the most popular poses for a prompt, for the "what everyone struck" chips
export function topPoses(crowd, k = 3) {
  return crowd.arche
    .map((a) => {
      let near = 0;
      for (const p of crowd.pts) if (dist(a.vec, p) < R) near++;
      const share = crowd.n ? near / crowd.n : 0;
      return { label: a.label, share, vec: a.vec, depth: depthFor(near, share) };
    })
    .filter((a) => a.share > 0)
    .sort((a, b) => b.share - a.share)
    .slice(0, k);
}

export function poseVerdict(results) {
  const depth = results.reduce((s, r) => s + (r.depth || 0), 0);
  const originals = results.filter((r) => r.tier === 'nobody').length;
  const base = { depth, originals, of: results.length };
  if (results.length && originals === results.length) return { ...base, edition: 'oneofone', title: 'Krillion dive', sub: 'four poses without a match in their crowds' };
  if (results.every((r) => r.tier === 'nothing')) return { ...base, edition: 'sea', title: 'camera shy', sub: 'the booth never saw you. step back and try again' };
  if (depth >= 3200) return { ...base, edition: 'deep', title: 'trench diver', sub: 'down where the fish bring their own lights' };
  if (depth >= 2200) return { ...base, edition: 'deep', title: 'abyss explorer', sub: 'most people never get this far down' };
  if (depth >= 1400) return { ...base, edition: 'deep', title: 'wreck diver', sub: 'past the sunlight, into the strange stuff' };
  if (depth >= 800) return { ...base, edition: 'sea', title: 'free diver', sub: 'a couple of originals in there' };
  if (depth >= 200) return { ...base, edition: 'sea', title: 'snorkeler', sub: 'you dipped a toe in' };
  return { ...base, edition: 'sea', title: 'paddler', sub: 'every pose a crowd favourite' };
}

const ZONES = [[0, 'the surface'], [200, 'twilight zone'], [1000, 'midnight zone'], [2400, 'the abyss'], [3400, 'the trenches'], [MAX_DEPTH, 'the very bottom']];
export const zoneAt = (m) => ZONES.filter(([d]) => Math.max(0, m || 0) >= d).pop()[1];
