import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARMS, R, TIER_POINTS, depthOf, specToVec, specToLandmarks, signature, dist, medianSig, buildPoseCrowd, judgePose, poseVerdict, pack, unpack, okPacked, PER_POSE, MAX_DEPTH, crowdDepths, indexPose, indexLine, indexFromHistogram, zoneAt } from '../src/pose/sig.js';
import { POSE_PROMPTS, poseById, dailyPoses, shootNo, pickPoses } from '../src/pose/prompts.js';
import { diveComparison, parseDive } from '../src/pose/dive-results.js';

test('landmarks for a pose read back as the same pose, any camera shape', () => {
  for (const [vw, vh] of [[1280, 720], [720, 1280], [640, 480]]) {
    for (const a of Object.keys(ARMS)) {
      const spec = { a, b: 'hip', tilt: 0.2, lean: -0.1 };
      const s = signature(specToLandmarks(spec, { vw, vh }), vw, vh);
      assert.ok(s, `${a} at ${vw}x${vh}`);
      assert.ok(dist(s, specToVec(spec)) < 0.1, `${a} at ${vw}x${vh}`);
    }
  }
});

test('no shoulders, no pose', () => {
  const lm = specToLandmarks({ a: 'up' });
  lm[11] = { ...lm[11], visibility: 0.1, x: 0.5, y: 0.5 };
  assert.equal(signature(lm, 1280, 720), null);
  assert.equal(signature(null), null);
  assert.equal(medianSig([null, null]), null);
});

test('either arm counts as the same pose', () => {
  assert.ok(dist(specToVec({ a: 'up', b: 'down' }), specToVec({ a: 'down', b: 'up' })) < 1e-9);
  assert.ok(dist(specToVec({ a: 'up', tilt: 0.3 }), specToVec({ b: 'up', tilt: -0.3 })) < 1e-9);
  assert.ok(dist(specToVec({ a: 'up' }), specToVec({ a: 'cross' })) > R);
});

test('the crowd favourite is common, an odd pose is rare, nobody seen is a no show', () => {
  const c = buildPoseCrowd(poseById('deal'));
  const fav = judgePose(c, specToVec({ a: 'up', b: 'up' }));
  assert.equal(fav.tier, 'everyone');
  assert.equal(fav.label, 'both arms up');
  const odd = judgePose(c, specToVec({ a: 'out', b: 'cheek', tilt: 0.5 }));
  assert.equal(odd.tier, 'nobody');
  assert.equal(odd.label, '');
  assert.equal(odd.depth, PER_POSE);
  assert.equal(fav.depth, 100);
  assert.equal(judgePose(c, null).tier, 'nothing');
});

test('the crowd learns from stored poses', () => {
  const odd = specToVec({ a: 'out', b: 'cheek', tilt: 0.5 });
  const p = poseById('deal');
  assert.equal(judgePose(buildPoseCrowd(p), odd).tier, 'nobody');
  const after = judgePose(buildPoseCrowd(p, [pack(odd), pack(odd)]), odd);
  assert.equal(after.tier, 'almost');
  assert.equal(after.near, 2);
  assert.ok(okPacked(pack(odd)));
  assert.ok(!okPacked([1, 2, 3]));
  assert.ok(!okPacked(pack(odd).map((n, i) => (i ? n : 99))));
  assert.ok(dist(unpack(pack(odd)), odd) < 0.1);
});

test('verdicts: one of one, ranks by depth, camera shy', () => {
  const n = (tier, depth) => ({ tier, depth });
  assert.equal(poseVerdict([n('nobody', PER_POSE), n('nobody', PER_POSE), n('nobody', PER_POSE), n('nobody', PER_POSE)]).edition, 'oneofone');
  assert.equal(poseVerdict([n('nothing', 0), n('nothing', 0)]).title, 'camera shy');
  assert.equal(poseVerdict([n('everyone', 40), n('everyone', 30), n('few', 90), n('everyone', 10)]).title, 'paddler');
  assert.equal(poseVerdict([n('nobody', 1000), n('almost', 850), n('rare', 600), n('almost', 850)]).title, 'trench diver');
  assert.equal(PER_POSE * 4, MAX_DEPTH);
});

test('fixed tier distances and the daily distribution exclude the current run', () => {
  assert.deepEqual(Object.values(TIER_POINTS).map(depthOf), [100, 300, 600, 850, 1000, 0]);
  const run = '01234567-89ab-cdef-0123-456789abcdef';
  const data = { shoot: 17, run, tiers: ['everyone', 'few', 'rare', 'almost'] };
  assert.deepEqual(parseDive(data, 17), { shoot: 17, run, depth: 1850 });
  assert.equal(parseDive({ ...data, tiers: ['toString', 'few', 'rare', 'almost'] }, 17), null);
  assert.equal(parseDive({ ...data, shoot: 8 }, 17), null);
  const result = diveComparison({ [run]: 1850, lower: 1200, tie: 1850, max: 4000 }, run, 1850);
  assert.equal(result.total, 3);
  assert.equal(result.shallower, 1);
  assert.equal(result.bins[4], 1);
  assert.equal(result.bins[7], 1);
  assert.equal(result.bins[15], 1);
});

test('daily shoot: same four poses all day, new set tomorrow', () => {
  assert.equal(shootNo(new Date(2026, 11, 15, 9)), 15);
  const a = dailyPoses(new Date(2026, 11, 15, 8)), b = dailyPoses(new Date(2026, 11, 15, 23));
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, dailyPoses(new Date(2026, 11, 16, 8)));
  assert.equal(new Set(a).size, 4);
  assert.equal(new Set(pickPoses(a)).size, 4);
});

test('Dec 17 repeats the Dec 16 lineup and Dec 18 resumes rotation', () => {
  const first = new Date(2026, 11, 16, 12);
  const repeat = new Date(2026, 11, 17, 12);
  const next = new Date(2026, 11, 18, 12);
  assert.equal(shootNo(repeat), 17);
  assert.deepEqual(dailyPoses(repeat), dailyPoses(first));
  assert.notDeepEqual(dailyPoses(next), dailyPoses(repeat));
});

test('every prompt: poses are told apart and one is a crowd favourite', () => {
  assert.equal(new Set(POSE_PROMPTS.map((p) => p.id)).size, POSE_PROMPTS.length);
  for (const p of POSE_PROMPTS) {
    const c = buildPoseCrowd(p);
    for (const [, , a, b] of p.c) assert.ok(ARMS[a] && ARMS[b], `${p.id}: ${a}/${b}`);
    for (let i = 0; i < c.arche.length; i++) for (let j = i + 1; j < c.arche.length; j++) {
      assert.ok(dist(c.arche[i].vec, c.arche[j].vec) > R, `${p.id}: ${c.arche[i].label} vs ${c.arche[j].label}`);
    }
    const tiers = c.arche.map((a) => judgePose(c, a.vec));
    assert.ok(tiers.some((t) => t.tier === 'everyone'), p.id);
    c.arche.forEach((a, i) => assert.equal(tiers[i].label, a.label, `${p.id}: ${a.label}`));
  }
});

test('a pose is indexed against every pose in the crowd', () => {
  const c = buildPoseCrowd(poseById('deal'));
  const depths = crowdDepths(c);
  assert.equal(depths.length, c.n);
  assert.equal(crowdDepths(c), depths); // cached
  const fav = indexPose(c, judgePose(c, specToVec({ a: 'up', b: 'up' })));
  const odd = indexPose(c, judgePose(c, specToVec({ a: 'out', b: 'cheek', tilt: 0.5 })));
  assert.equal(fav.of, c.n);
  assert.ok(fav.deeperThan < 0.3, `favourite ${fav.deeperThan}`);
  assert.ok(odd.deeperThan > 0.8, `odd ${odd.deeperThan}`);
  assert.match(indexLine(odd), /^deeper than \d+% of \d+ demo poses$/);
  // At 20 recorded poses the prompt switches to the live crowd.
  const bigger = buildPoseCrowd(poseById('deal'), Array.from({ length: 40 }, () => pack(specToVec({ a: 'up', b: 'up' }))));
  assert.equal(indexPose(bigger, judgePose(bigger, specToVec({ a: 'out', b: 'cheek', tilt: 0.5 }))).of, 40);
  assert.equal(bigger.seeded, false);
  assert.equal(judgePose(bigger, specToVec({ a: 'up', b: 'up' })).near, 40);
});

test('the all-prompt histogram counts recorded poses and excludes ties from the percentile', () => {
  const ix = indexFromHistogram([[200, 12], [500, 4], [900, 4]], 500);
  assert.deepEqual(ix, { of: 20, deeperThan: 0.6 });
  assert.equal(indexLine(ix, 'recorded'), 'deeper than 60% of 20 recorded poses');
  assert.equal(indexFromHistogram([], 500), null);
});

test('depth zones never break on odd numbers', () => {
  assert.equal(zoneAt(-12), 'the surface');
  assert.equal(zoneAt(undefined), 'the surface');
  assert.equal(zoneAt(1500), 'midnight zone');
  assert.equal(zoneAt(10932), 'the very bottom');
});
