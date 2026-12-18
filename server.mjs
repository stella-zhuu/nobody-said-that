// Local dev server: static files + a tiny answer tally (the crowd that learns).
//   node server.mjs            -> http://localhost:3540
//   GET  /api/said?p=<prompt>  -> { counts: { <key>: { n, l } } }
//   POST /api/said {p, k, l}   -> counts one answer
//   GET  /api/posed?p=<prompt> -> { s: [[11 small ints], ...] }  pose shapes, newest last
//   POST /api/posed {p, s}     -> stores one pose shape (numbers only, never a photo)
// Tallies live in data/said.json and data/posed.json (local only; a deploy would use Netlify Blobs).
// /pose is the pose booth (pose.html).
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { POSE_PROMPTS, shootNo } from './src/pose/prompts.js';
import { buildPoseCrowd, crowdDepths, okPacked } from './src/pose/sig.js';
import { diveComparison, parseDive } from './src/pose/dive-results.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT) || 3540;
const DATA = join(here, 'data/said.json');
const POSED = join(here, 'data/posed.json');
const DIVES = join(here, 'data/dive-results.json');
const POSE_CAP = 1500; // newest pose shapes kept per prompt

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm', '.wasm': 'application/wasm',
};

let said = {};
try { said = JSON.parse(await readFile(DATA, 'utf8')); } catch {}
let posed = {};
try { posed = JSON.parse(await readFile(POSED, 'utf8')); } catch {}
let dives = {};
try { dives = JSON.parse(await readFile(DIVES, 'utf8')); } catch {}
const timers = {};
const saveLater = (file, get) => {
  clearTimeout(timers[file]);
  timers[file] = setTimeout(async () => {
    await mkdir(join(here, 'data'), { recursive: true });
    await writeFile(file, JSON.stringify(get()));
  }, 400);
};
const persist = () => saveLater(DATA, () => said);

const json = (res, code, obj) => res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(obj));
const okPrompt = (p) => typeof p === 'string' && /^[a-z0-9-]{1,24}$/.test(p);

async function api(req, res, url) {
  if (req.method === 'GET') {
    const p = url.searchParams.get('p');
    if (!okPrompt(p)) return json(res, 400, { error: 'bad prompt' });
    return json(res, 200, { counts: said[p] || {} });
  }
  if (req.method === 'POST') {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 2000) return json(res, 413, { error: 'too big' });
    }
    let d;
    try { d = JSON.parse(body); } catch { return json(res, 400, { error: 'bad json' }); }
    const k = typeof d.k === 'string' ? d.k.trim() : '';
    if (!okPrompt(d.p) || !/^[a-z0-9 ]{1,60}$/.test(k)) return json(res, 400, { error: 'bad answer' });
    const l = String(d.l || k).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 48) || k;
    const bucket = (said[d.p] ||= {});
    if (!bucket[k] && Object.keys(bucket).length >= 5000) return json(res, 200, { ok: true, full: true });
    bucket[k] = { n: (bucket[k]?.n || 0) + 1, l: bucket[k]?.l || l };
    persist();
    return json(res, 200, { ok: true, n: bucket[k].n });
  }
  return json(res, 405, { error: 'method' });
}

const poseDepths = new Map();
let poseHistogram;

function allPoseDepths() {
  if (poseHistogram) return poseHistogram;
  const counts = new Map();
  for (const prompt of POSE_PROMPTS) {
    const stored = posed[prompt.id];
    if (!stored?.length) continue;
    if (!poseDepths.has(prompt.id)) {
      const crowd = buildPoseCrowd(prompt, stored);
      const depths = crowd.live ? crowdDepths(crowd).slice(-crowd.live) : [];
      poseDepths.set(prompt.id, depths);
    }
    for (const depth of poseDepths.get(prompt.id)) {
      counts.set(depth, (counts.get(depth) || 0) + 1);
    }
  }
  poseHistogram = [...counts];
  return poseHistogram;
}

async function poseApi(req, res, url) {
  if (req.method === 'GET') {
    const p = url.searchParams.get('p');
    if (!okPrompt(p)) return json(res, 400, { error: 'bad prompt' });
    const s = posed[p] || [];
    if (url.searchParams.has('index')) return json(res, 200, { s, histogram: allPoseDepths() });
    return json(res, 200, { s });
  }
  if (req.method === 'POST') {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 600) return json(res, 413, { error: 'too big' });
    }
    let d;
    try { d = JSON.parse(body); } catch { return json(res, 400, { error: 'bad json' }); }
    if (!okPrompt(d.p) || !okPacked(d.s)) return json(res, 400, { error: 'bad pose' });
    const list = (posed[d.p] ||= []);
    list.push(d.s);
    poseDepths.delete(d.p);
    poseHistogram = null;
    if (list.length > POSE_CAP) list.splice(0, list.length - POSE_CAP);
    saveLater(POSED, () => posed);
    return json(res, 200, { ok: true, n: list.length });
  }
  return json(res, 405, { error: 'method' });
}

async function diveApi(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method' });
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2000) return json(res, 413, { error: 'too big' });
  }
  let dive;
  try { dive = parseDive(JSON.parse(body), shootNo()); } catch {}
  if (!dive) return json(res, 400, { error: 'bad dive' });
  const { shoot, run, depth } = dive;
  const runs = (dives[shoot] ??= {});
  if (!Object.hasOwn(runs, run) && Object.keys(runs).length < 10000) {
    runs[run] = depth;
    saveLater(DIVES, () => dives);
  }
  return json(res, 200, diveComparison(runs, run, runs[run] ?? depth));
}

// dev only: POST a data URL to /__shot?name=x and it's saved as design/shots/x.png|jpg
async function saveShot(req, res) {
  let body = '';
  for await (const chunk of req) body += chunk;
  const name = (new URL(req.url, 'http://x').searchParams.get('name') || 'shot').replace(/[^\w-]/g, '');
  const m = /^data:image\/(png|jpeg)\b.*?;base64,(.+)$/s.exec(body);
  if (!m) return res.writeHead(400).end('bad image');
  await mkdir(join(here, 'design/shots'), { recursive: true });
  await writeFile(join(here, 'design/shots', `${name}.${m[1] === 'png' ? 'png' : 'jpg'}`), Buffer.from(m[2], 'base64'));
  res.writeHead(200).end('ok');
}

createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch { return res.writeHead(400).end('bad request'); }
  if (url.pathname === '/api/said') return api(req, res, url);
  if (url.pathname === '/api/posed') return poseApi(req, res, url);
  if (url.pathname === '/api/dive-results') return diveApi(req, res);
  if (req.method === 'POST' && url.pathname === '/__shot') return saveShot(req, res);
  let path;
  try { path = decodeURIComponent(url.pathname); } catch { return res.writeHead(400).end('bad request'); }
  if (['/text', '/text/', '/text.html'].includes(path)) return res.writeHead(301, { Location: '/pose' }).end();
  const rel = normalize(['/', '/index.html', '/pose', '/pose/'].includes(path) ? '/pose.html' : path).replace(/^(\.\.[/\\])+/, '');
  if (/^[/\\](node_modules|test|data|design|\.claude)([/\\]|$)/.test(rel) || /server\.mjs$/.test(rel)) return res.writeHead(404).end('not found');
  try {
    const body = await readFile(join(here, rel));
    res.writeHead(200, { 'Content-Type': types[extname(rel)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(port, () => console.log(`nobody said that on http://localhost:${port}`));
