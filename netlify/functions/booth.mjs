import { getStore } from '@netlify/blobs';
import { POSE_PROMPTS, poseById, shootNo } from '../../src/pose/prompts.js';
import { buildPoseCrowd, crowdDepths, okPacked } from '../../src/pose/sig.js';
import { diveComparison, parseDive } from '../../src/pose/dive-results.js';

export const config = { path: ['/api/posed', '/api/said', '/api/dive-results'] };

const poseLimit = 1500;
const promptId = /^[a-z0-9-]{1,24}$/;
const textKey = /^[a-z0-9 ]{1,60}$/;
const depthCache = new Map();
const json = (body, status = 200) => Response.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store' },
});

function histogram(poses) {
  const combined = new Map();
  for (const prompt of POSE_PROMPTS) {
    const stored = poses[prompt.id];
    if (!stored?.length) continue;

    const signature = JSON.stringify(stored);
    let entry = depthCache.get(prompt.id);
    if (entry?.signature !== signature) {
      const crowd = buildPoseCrowd(prompt, stored);
      entry = { signature, depths: crowd.live ? crowdDepths(crowd).slice(-crowd.live) : [] };
      depthCache.set(prompt.id, entry);
    }
    for (const depth of entry.depths) {
      combined.set(depth, (combined.get(depth) ?? 0) + 1);
    }
  }
  return [...combined];
}

async function update(store, key, apply) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const entry = await store.getWithMetadata(key, { type: 'json' });
    const state = entry?.data ?? {};
    const result = apply(state);
    if (result.full) return json(result);
    const condition = entry ? { onlyIfMatch: entry.etag } : { onlyIfNew: true };
    const { modified } = await store.setJSON(key, state, condition);
    if (modified) return json(result);
  }
  return json({ error: 'busy, try again' }, 503);
}

export function createBoothHandler(openStore) {
  return async (request) => {
    const url = new URL(request.url);
    const isPose = url.pathname === '/api/posed';
    const isDive = url.pathname === '/api/dive-results';
    const validPrompt = (id) => typeof id === 'string' && promptId.test(id) && (!isPose || Boolean(poseById(id)));
    const store = openStore();

    if (request.method === 'GET') {
      if (isDive) return json({ error: 'method' }, 405);
      const id = url.searchParams.get('p');
      if (!validPrompt(id)) return json({ error: 'bad prompt' }, 400);
      if (!isPose) return json({ counts: await store.get(`text/${id}`, { type: 'json' }) ?? {} });

      const all = await store.get('poses', { type: 'json' }) ?? {};
      const response = { s: all[id] ?? [] };
      if (url.searchParams.has('index')) response.histogram = histogram(all);
      return json(response);
    }

    if (request.method !== 'POST') return json({ error: 'method' }, 405);
    const limit = isPose ? 600 : 2000;
    if (Number(request.headers.get('content-length')) > limit) return json({ error: 'too big' }, 413);
    const body = await request.arrayBuffer();
    if (body.byteLength > limit) return json({ error: 'too big' }, 413);
    let data;
    try { data = JSON.parse(new TextDecoder().decode(body)); }
    catch { return json({ error: 'bad json' }, 400); }
    if (isDive) {
      const dive = parseDive(data, shootNo());
      if (!dive) return json({ error: 'bad dive' }, 400);
      const { shoot, run, depth } = dive;
      return update(store, `daily-dive-v2/${shoot}`, (runs) => {
        // Requests may be retried. Keep the score of the first submit for this run.
        if (Object.hasOwn(runs, run)) return { ...diveComparison(runs, run, runs[run]), full: true };
        if (Object.keys(runs).length >= 10000) return { ...diveComparison(runs, run, depth), full: true };
        runs[run] = depth;
        return diveComparison(runs, run, depth);
      });
    }
    if (!validPrompt(data?.p)) return json({ error: 'bad prompt' }, 400);

    if (isPose) {
      if (!okPacked(data.s)) return json({ error: 'bad pose' }, 400);
      return update(store, 'poses', (state) => {
        const poses = state[data.p] ??= [];
        poses.push(data.s);
        if (poses.length > poseLimit) poses.splice(0, poses.length - poseLimit);
        return { ok: true, n: poses.length };
      });
    }

    const key = typeof data.k === 'string' ? data.k.trim() : '';
    if (!textKey.test(key)) return json({ error: 'bad answer' }, 400);
    const label = String(data.l || key).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 48) || key;

    return update(store, `text/${data.p}`, (state) => {
      const previous = Object.hasOwn(state, key) ? state[key] : undefined;
      if (!previous && Object.keys(state).length >= 5000) return { ok: true, full: true };
      const n = (previous?.n ?? 0) + 1;
      state[key] = { n, l: previous?.l ?? label };
      return { ok: true, n };
    });
  };
}

export default createBoothHandler(() => getStore({ name: 'booth-crowd', consistency: 'strong' }));
