import { MAX_DEPTH, SHOOT_LEN, TIER_POINTS, depthOf } from './sig.js';

export const DEPTH_BIN = 250;
const BIN_COUNT = MAX_DEPTH / DEPTH_BIN;

function summarizeDives(runs, exclude) {
  const bins = Array(BIN_COUNT).fill(0);
  const scores = [];
  for (const [id, depth] of Object.entries(runs)) {
    if (id === exclude) continue;
    bins[Math.min(BIN_COUNT - 1, Math.floor(depth / DEPTH_BIN))]++;
    scores.push(depth);
  }
  return { bins, scores };
}

export function parseDive(body, today) {
  if (!Number.isInteger(body?.shoot) || body.shoot < 1 || Math.abs(body.shoot - today) > 1) return null;
  if (typeof body.run !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(body.run)) return null;
  if (!Array.isArray(body.tiers) || body.tiers.length !== SHOOT_LEN || !body.tiers.every(tier => typeof tier === 'string' && Object.hasOwn(TIER_POINTS, tier))) return null;
  return { shoot: body.shoot, run: body.run, depth: body.tiers.reduce((sum, tier) => sum + depthOf(TIER_POINTS[tier]), 0) };
}

export function diveComparison(runs, run, depth) {
  const { bins, scores } = summarizeDives(runs, run);
  return { bins, total: scores.length, shallower: scores.filter(score => score < depth).length };
}
