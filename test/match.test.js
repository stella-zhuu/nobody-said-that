import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyOf, isGibberish, buildCrowd, judge, findAnswer, verdict, points, depthOf, zoneAt } from '../src/match.js';
import { PROMPTS, byId, pickSet, dailySet, diveNo, MAX_DEPTH } from '../src/prompts.js';

const crowd = (id, extra) => buildCrowd(byId(id), extra);

test('keys ignore articles, plurals, case and punctuation', () => {
  assert.equal(keyOf('The Batteries!'), 'battery');
  assert.equal(keyOf("I'm tired"), 'tired');
  assert.equal(keyOf('Jalapeños'), 'jalapeno');
  assert.equal(keyOf('  '), '');
});

test('matches aliases, typos, word order and extra words', () => {
  const c = crowd('pizza');
  assert.equal(findAnswer(c, 'Pepperoni').label, 'pepperoni');
  assert.equal(findAnswer(c, 'peperoni').label, 'pepperoni');
  assert.equal(findAnswer(c, 'a big pepperoni').label, 'pepperoni');
  assert.equal(findAnswer(c, 'rocket').label, 'arugula');
  assert.equal(findAnswer(crowd('duo'), 'robin & batman').label, 'batman and robin');
  assert.equal(findAnswer(c, 'gummy worms'), null);
});

test('short words only match exactly', () => {
  const c = crowd('fight');
  assert.equal(findAnswer(c, 'cat').label, 'a cat');
  assert.equal(findAnswer(c, 'car'), null);
});

test('judging: obvious, rare, new, nothing', () => {
  const c = crowd('cinema');
  const pop = judge(c, 'popcorn');
  assert.equal(pop.tier, 'everyone');
  assert.ok(pop.points < 20);
  const rare = judge(c, 'a whole rotisserie chicken');
  assert.equal(rare.tier, 'almost');
  assert.ok(rare.points > 95);
  const fresh = judge(c, 'pickled onions', () => 0);
  assert.equal(fresh.tier, 'nobody');
  assert.equal(fresh.points, 100);
  assert.equal(judge(c, '').tier, 'nothing');
  assert.equal(judge(c, 'the').tier, 'nothing');
});

test('the crowd learns from real answers', () => {
  const c = crowd('cinema', { 'pickled onion': { n: 3, l: 'pickled onions' }, popcorn: { n: 10, l: 'popcorn' } });
  const r = judge(c, 'Pickled onions');
  assert.equal(r.tier, 'almost');
  assert.equal(r.n, 3);
  assert.equal(findAnswer(c, 'popcorn').n, findAnswer(crowd('cinema'), 'popcorn').n + 10);
});

test('gibberish is caught, real short answers are not', () => {
  for (const g of ['asdfgh', 'xkcdtt', 'aaaaa', 'qwerty']) assert.ok(isGibberish(g), g);
  for (const ok of ['ice', 'x', 'no', 'mochi', 'pb&j', '', '!!!']) assert.ok(!isGibberish(ok), ok);
});

test('depth and verdicts', () => {
  assert.equal(points(0), 100);
  assert.ok(points(0.3) < 15);
  assert.ok(depthOf(100) * 7 <= MAX_DEPTH && depthOf(100) * 7 > MAX_DEPTH - 10);
  assert.equal(zoneAt(0), 'the surface');
  assert.equal(zoneAt(3800), 'the midnight zone');
  assert.equal(zoneAt(10934), 'the trench floor');
  const r = (tier, pts) => ({ tier, points: pts, depth: depthOf(pts) });
  assert.equal(verdict(Array(7).fill(r('everyone', 12))).title, 'barely got wet');
  const deepest = verdict(Array(7).fill(r('nobody', 100)));
  assert.equal(deepest.edition, 'trench');
  assert.equal(deepest.title, 'the trench floor');
  const mixed = verdict([r('everyone', 6), r('almost', 94), r('rare', 82), r('nobody', 100), r('few', 48), r('everyone', 20), r('rare', 75)]);
  assert.equal(mixed.title, 'the abyss');
  assert.equal(mixed.edition, 'deep');
});

test('a daily dive is the same all day and changes tomorrow', () => {
  const d = new Date(2026, 11, 11, 9), e = new Date(2026, 11, 11, 23), f = new Date(2026, 11, 12, 9);
  assert.equal(diveNo(d), 11);
  assert.deepEqual(dailySet(d), dailySet(e));
  assert.notDeepEqual(dailySet(d), dailySet(f));
  assert.equal(new Set(dailySet(d)).size, 7);
});

test('prompt data is sane', () => {
  const seen = new Set();
  for (const p of PROMPTS) {
    assert.ok(!seen.has(p.id), `dupe id ${p.id}`);
    seen.add(p.id);
    assert.match(p.id, /^[a-z0-9-]{1,24}$/);
    assert.ok(p.a.length >= 15, `${p.id} has few answers`);
    const c = buildCrowd(p);
    // every label and alias finds its own answer
    for (const [label] of p.a) assert.equal(findAnswer(c, label).label, label, `${p.id}: ${label}`);
    // the top answer is common, the long tail is rare
    assert.equal(judge(c, c.answers[0].label).tier, 'everyone', `${p.id} top`);
  }
  const set = pickSet(['pizza']);
  assert.equal(new Set(set).size, 7);
  assert.ok(!set.includes('pizza'));
});
