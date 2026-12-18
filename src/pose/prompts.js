// Pose prompts and the starting crowd for each: our best guesses at what most
// people strike. Each pose is [label, people, armA, armB, {tilt, lean, hx}?]
// using the arm shapes in sig.js (which arm is which doesn't matter).
// Real poses are added on top by the server (/api/posed), so the crowd learns.

import { rng, SHOOT_LEN } from './sig.js';

export const POSE_PROMPTS = [
  { id: 'deal', text: 'your just-closed-a-deal pose', c: [
    ['both arms up', 30, 'up', 'up'], ['the fist pump', 26, 'flex', 'down'], ['the big v', 14, 'v', 'v'],
    ['power pose', 12, 'hip', 'hip'], ['finger guns', 10, 'point', 'point'], ['smug arms crossed', 8, 'cross', 'cross']] },
  { id: 'notme', text: 'your "it wasn\'t me" pose', c: [
    ['the shrug', 34, 'shrug', 'shrug'], ['hands up', 26, 'flex', 'flex'], ['pointing at someone else', 14, 'side', 'down'],
    ['hand over mouth', 10, 'mouth', 'down'], ['innocent prayer hands', 8, 'pray', 'pray']] },
  { id: 'firstday', text: 'your first-day-of-school photo', c: [
    ['stiff arms by your sides', 30, 'down', 'down'], ['thumbs up', 18, 'thumbs', 'down'], ['peace sign', 16, 'peace', 'down'],
    ['the wave', 16, 'wave', 'down'], ['hands on hips', 8, 'hip', 'hip']] },
  { id: 'wifi', text: 'your "the wifi is down" pose', c: [
    ['the facepalm', 28, 'brow', 'down'], ['both hands on your head', 26, 'head', 'head'], ['the shrug', 16, 'shrug', 'shrug'],
    ['phone in the air', 12, 'up', 'down'], ['arms crossed', 8, 'cross', 'cross']] },
  { id: 'album', text: 'your album cover', c: [
    ['arms crossed', 26, 'cross', 'cross'], ['the thinker', 16, 'chin', 'down'], ['hands in your hair', 14, 'head', 'head'],
    ['moody, head tilted', 14, 'down', 'down', { tilt: 0.3 }], ['one hand on hip', 10, 'hip', 'down']] },
  { id: 'ex', text: 'your "just saw my ex" pose', c: [
    ['hand over mouth', 28, 'mouth', 'down'], ['hiding behind your hands', 24, 'cheek', 'cheek'], ['arms crossed', 12, 'cross', 'cross'],
    ['the point', 12, 'point', 'down'], ['both hands on your head', 10, 'head', 'head']] },
  { id: 'hero', text: 'your superhero pose', c: [
    ['fists on hips', 42, 'hip', 'hip'], ['up, up and away', 22, 'up', 'down'], ['double flex', 14, 'flex', 'flex'], ['arms out, flying', 8, 'out', 'out']] },
  { id: 'gym', text: 'your gym mirror selfie', c: [
    ['double bicep', 36, 'flex', 'flex'], ['one bicep', 24, 'flex', 'down'], ['phone up high, other arm flexed', 14, 'up', 'flex'], ['hand on hip', 10, 'hip', 'down']] },
  { id: 'friday', text: 'your "it\'s friday" pose', c: [
    ['both arms up', 28, 'up', 'up'], ['the v', 20, 'v', 'v'], ['raise the roof', 14, 'flex', 'flex'],
    ['the wave', 12, 'wave', 'down'], ['finger guns', 10, 'point', 'point']] },
  { id: 'thinking', text: 'your thinking-really-hard pose', c: [
    ['hand on chin', 46, 'chin', 'down'], ['chin on a crossed arm', 18, 'chin', 'cross'], ['scratching your head', 16, 'head', 'down'], ['finger to temple', 10, 'brow', 'down']] },
  { id: 'carpet', text: 'your red carpet pose', c: [
    ['one hand on hip', 38, 'hip', 'down'], ['both hands on hips', 16, 'hip', 'hip'], ['the wave', 16, 'wave', 'down'],
    ['peace sign', 10, 'peace', 'hip'], ['over the shoulder', 8, 'down', 'down', { lean: 0.18, hx: 0.3 }]] },
  { id: 'food', text: 'your "the food\'s here" pose', c: [
    ['both arms up', 24, 'up', 'up'], ['prayer hands', 18, 'pray', 'pray'], ['double fist pump', 16, 'fist', 'fist'],
    ['hand on heart', 10, 'chest', 'down'], ['the chef\'s kiss', 10, 'mouth', 'down']] },
  { id: 'gossip', text: 'your "tell me everything" pose', c: [
    ['chin in both hands', 30, 'chin', 'chin'], ['hand to ear', 20, 'ear', 'down'], ['hand over mouth', 16, 'mouth', 'down'],
    ['arms crossed, leaning in', 12, 'cross', 'cross', { lean: 0.12 }]] },
  { id: 'cold', text: 'your "i\'m freezing" pose', c: [
    ['hugging yourself', 50, 'cross', 'cross'], ['hands to your mouth', 18, 'mouth', 'mouth'], ['rubbing your hands together', 10, 'pray', 'pray'], ['stiff as a board', 8, 'down', 'down']] },
  { id: 'podium', text: 'your first-place podium pose', c: [
    ['both arms up', 32, 'up', 'up'], ['the v', 24, 'v', 'v'], ['double flex', 14, 'flex', 'flex'],
    ['the fist pump', 12, 'flex', 'down'], ['the salute', 6, 'salute', 'down']] },
  { id: 'heard', text: 'your "did you hear that?" pose', c: [
    ['hand to ear', 42, 'ear', 'down'], ['hand over mouth', 16, 'mouth', 'down'], ['arms crossed', 10, 'cross', 'cross'], ['pointing over there', 10, 'side', 'down']] },
  { id: 'yoga', text: 'your yoga-class pose', c: [
    ['prayer hands', 36, 'pray', 'pray'], ['arms up to the sky', 26, 'up', 'up'], ['arms out wide', 20, 'out', 'out'], ['tree pose, hands over your head', 8, 'heart', 'heart']] },
  { id: 'lookat', text: 'your "look at this" pose', c: [
    ['pointing to the side', 32, 'side', 'down'], ['the ta-da', 24, 'shrug', 'shrug'], ['pointing up', 12, 'flex', 'down'], ['both arms out', 10, 'out', 'out']] },
  { id: 'kisscam', text: 'your caught-on-the-kiss-cam pose', c: [
    ['hiding behind your hands', 26, 'cheek', 'cheek'], ['hand over mouth', 20, 'mouth', 'down'], ['making a heart', 16, 'heart', 'heart'],
    ['the wave', 14, 'wave', 'down'], ['arms crossed', 8, 'cross', 'cross']] },
  { id: 'gasp', text: 'your dramatic gasp', c: [
    ['hand over mouth', 36, 'mouth', 'down'], ['clutching your chest', 20, 'chest', 'down'], ['hands on your cheeks', 16, 'cheek', 'cheek'], ['arms flung up', 8, 'v', 'v']] },
  { id: 'boss', text: 'your "the boss just walked in" pose', c: [
    ['stiff arms by your sides', 30, 'down', 'down'], ['arms crossed', 16, 'cross', 'cross'], ['the salute', 12, 'salute', 'down'],
    ['the wave', 12, 'wave', 'down'], ['the thinker', 8, 'chin', 'down']] },
  { id: 'song', text: 'your "they\'re playing my song" pose', c: [
    ['both arms up', 22, 'up', 'up'], ['hands in the air, waving', 20, 'wave', 'wave'], ['pointing at the dj', 16, 'point', 'point'], ['hand on heart', 10, 'chest', 'down']] },
  { id: 'grad', text: 'your graduation photo', c: [
    ['arms by your sides', 24, 'down', 'down'], ['diploma in the air', 22, 'up', 'down'], ['the fist pump', 16, 'flex', 'down'],
    ['peace sign', 14, 'peace', 'down'], ['hand on hip', 10, 'hip', 'down']] },
  { id: 'again', text: 'your "not this again" pose', c: [
    ['the facepalm', 40, 'brow', 'down'], ['hands on your head', 24, 'head', 'head'], ['the shrug', 16, 'shrug', 'shrug'], ['arms crossed', 10, 'cross', 'cross']] },
  { id: 'holiday', text: 'your "i\'m on holiday" pose', c: [
    ['arms out wide', 26, 'out', 'out'], ['hands behind your head', 24, 'head', 'head'], ['peace sign', 16, 'peace', 'down'], ['the v', 10, 'v', 'v']] },
  { id: 'lottery', text: 'your "i won the lottery" pose', c: [
    ['both arms up', 30, 'up', 'up'], ['hands on your head', 22, 'head', 'head'], ['both hands over mouth', 18, 'mouth', 'mouth'], ['the v', 12, 'v', 'v']] },
  { id: 'dance', text: 'your signature dance move, frozen', c: [
    ['raise the roof', 28, 'flex', 'flex'], ['point to the sky', 18, 'up', 'hip'], ['arms up', 16, 'up', 'up'],
    ['hands in the air, waving', 12, 'wave', 'wave'], ['the shrug', 8, 'shrug', 'shrug']] },
  { id: 'cover', text: 'your magazine cover pose', c: [
    ['hand on hip', 30, 'hip', 'down'], ['hands in your hair', 22, 'head', 'head'], ['hand on cheek', 16, 'cheek', 'down'], ['arms crossed', 12, 'cross', 'cross']] },
  { id: 'arrivals', text: 'your airport arrivals pose', c: [
    ['the big wave', 30, 'wave', 'down'], ['arms out for a hug', 30, 'out', 'out'], ['both arms up', 14, 'up', 'up'], ['hand on heart', 8, 'chest', 'down']] },
  { id: 'horror', text: 'your horror-movie pose', c: [
    ['hands on your cheeks', 30, 'cheek', 'cheek'], ['arms flung up, screaming', 22, 'v', 'v'], ['arms up, defending', 16, 'flex', 'flex'], ['hiding, arms crossed', 10, 'cross', 'cross']] },
];

export const poseById = (id) => POSE_PROMPTS.find((p) => p.id === id);

const DAY0 = Date.UTC(2026, 11, 1); // shoot no. 1 = 1 dec 2026
export const shootNo = (d = new Date()) => Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - DAY0) / 86400000) + 1;

export function pickPoses(avoid = [], n = SHOOT_LEN, rand = Math.random) {
  const pool = POSE_PROMPTS.filter((p) => !avoid.includes(p.id));
  const src = pool.length >= n ? pool : POSE_PROMPTS.slice();
  const out = [];
  while (out.length < n) out.push(src.splice(Math.floor(rand() * src.length), 1)[0].id);
  return out;
}
// Repeat the Dec 16 lineup on Dec 17 while keeping the daily shoot number.
const repeatedLineups = new Map([[17, 16]]);

export function dailyPoses(d = new Date()) {
  const day = shootNo(d);
  return pickPoses([], SHOOT_LEN, rng('shoot' + (repeatedLineups.get(day) ?? day)));
}
