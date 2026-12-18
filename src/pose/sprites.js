// Our own pixel sprites, drawn as text. One character = one pixel; '.' is empty.

const S = {
  cloudL: { pal: { w: '#ffffff', c: '#d9eefb' }, rows: [
    '........wwww............',
    '......wwwwwwww..........',
    '...wwwwwwwwwwwww.wwww...',
    '..wwwwwwwwwwwwwwwwwwwww.',
    '.wwwwwwwwwwwwwwwwwwwwwww',
    'wwwwwwwwwwwwwwwwwwwwwwww',
    'cccwwwwwwwwwwwwwwwwwwccc',
    '.cccccccccccccccccccccc.',
  ] },
  cloudS: { pal: { w: '#ffffff', c: '#d9eefb' }, rows: [
    '....wwww......',
    '..wwwwwwww.ww.',
    '.wwwwwwwwwwwww',
    'wwwwwwwwwwwwww',
    '.cccccccccccc.',
  ] },
  bird: { pal: { k: '#2b3f5c' }, rows: ['k...k', '.k.k.'] },
  fish: { pal: { o: '#ffb547', O: '#ffd98a', e: '#1a1030' }, rows: [
    'o...ooo.',
    'oo.ooOOo',
    '.oooOOeo',
    'oo.ooooo',
    'o...ooo.',
  ] },
  fishB: { pal: { o: '#ff7a59', O: '#ffb59e', e: '#1a1030' }, rows: [
    'o..oooo..',
    'oooOOOooo',
    '.ooOOOooe',
    'oooooooo.',
    'o..oooo..',
  ] },
  turtle: { pal: { g: '#2f8f5b', G: '#6cc48a', f: '#9bd69e', e: '#1a1030' }, rows: [
    '.....ggggg.......',
    '...ggGgGgGgg..ff.',
    '..gGgGgGgGgGg.fff',
    '.fgggggggggggffef',
    'ffgGgGgGgGgGgf...',
    'f..ff......ff....',
  ] },
  jelly: { pal: { j: '#c79bff', J: '#ecdcff', w: '#ffffff' }, rows: [
    '..jjjjj..',
    '.jJJJJJj.',
    'jJwJJJJJj',
    'jJJJJJJJj',
    'jjjjjjjjj',
    '.j.j.j.j.',
    '.j.j.j.j.',
    'j..j.j..j',
    '.j.j..j..',
    '..j..j...',
  ] },
  whale: { pal: { k: '#0b2f57', b: '#2b5c8c', e: '#9cc6ec' }, rows: [
    '..........kkkkkkkkkk................',
    '.......kkkkkkkkkkkkkkkkkk...........',
    '.....kkkkkkkkkkkkkkkkkkkkkkk........',
    '...kkkkekkkkkkkkkkkkkkkkkkkkkk...kk.',
    '..kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk',
    '.kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk.kk',
    'kkkbbbbbbbbbbkkkkkkkkkkkkkkkkkk.....',
    'kkbbbbbbbbbbbbbbkkkkkkkkkkkk........',
    '.kkbbbbbbbbbbbbbbbkkkkkkkk..........',
    '...kkkkkbbbbbbbkkkkkk...............',
    '.......kkkkkkkkk....................',
  ] },
  // the mascot: an anglerfish whose lure is a flash bulb
  angler: { pal: { k: '#160c2b', p: '#5a3d96', P: '#8b6fd0', t: '#fff6e3', E: '#fff6e3', e: '#160c2b', y: '#ffe45c', w: '#ffffff', r: '#ff7a59' }, rows: [
    '.yy.....................',
    'ywwy....................',
    'ywwy....................',
    '.yy.....................',
    '..k.....................',
    '...k......kkkkkk........',
    '....k...kkppppppkk......',
    '....k.kkpppppppppkk.....',
    '.....kpEEpppppppppk..kk.',
    '....kpEeEpppppppppkkkpk.',
    '...kppEEpppppppppppppppk',
    '..kttttpppppppPPpppppkk.',
    '..k.r.tpppppPPPPpppppk..',
    '..kttttppppPPPPPpppppkk.',
    '...kpppppppPPPPpppppppk.',
    '....kkpppppppppppkkkpk..',
    '......kkkkkkkkkkk...kk..',
  ] },
  // a little photo booth: on the jetty at the start, sunk at the very bottom
  booth: { pal: { b: '#7a4b2e', B: '#a8704a', r: '#d84a3a', R: '#a3291f', y: '#ffe45c', k: '#1a1030', w: '#fff6e3' }, rows: [
    '...yyyyyy...',
    '...ykykky...',
    '...yyyyyy...',
    'bbbbbbbbbbbb',
    'bBBBBBBBBBBb',
    'bBrrrrRrrrBb',
    'bBrRrrRrRrBb',
    'bBrRrrRrRrBb',
    'bBrrrrRrrrBb',
    'bBrRrrRrRrBb',
    'bBrRrrRrRrBb',
    'bBrrrrRrrrBb',
    'bBrRrrRrRrBb',
    'bBBBBBBBBBBb',
    'bBwkkkkkkwBb',
    'bBBBBBBBBBBb',
    'bbbbbbbbbbbb',
    '.b........b.',
  ] },
};

const cache = new Map();
// a sprite as a canvas, `k` canvas pixels per sprite pixel, optionally flipped
export function sprite(name, k = 1, flip = false) {
  const key = `${name}:${k}:${flip}`;
  if (cache.has(key)) return cache.get(key);
  const s = S[name];
  const w = s.rows[0].length, h = s.rows.length;
  const c = document.createElement('canvas');
  c.width = w * k;
  c.height = h * k;
  const x = c.getContext('2d');
  s.rows.forEach((row, y) => [...row].forEach((ch, i) => {
    if (ch === '.' || !s.pal[ch]) return;
    x.fillStyle = s.pal[ch];
    x.fillRect((flip ? w - 1 - i : i) * k, y * k, k, k);
  }));
  cache.set(key, c);
  return c;
}
export const size = (name) => ({ w: S[name].rows[0].length, h: S[name].rows.length });

// ordered dither, for pixel-art gradients
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

export const SKY = ['#4d80ac', '#608dad', '#7ba3ba', '#99b7c7', '#b5ced7', '#c9dde3', '#e2ebef'].map(hex);
export const SEA = ['#347da1', '#286487', '#1e5174', '#184266', '#153552', '#132a48', '#11223d', '#101934', '#0d132c', '#0b1025', '#080c20', '#060a18'].map(hex);

// sea colour index for a world depth w (0 = surface, 1 = the floor)
export const seaIdx = (w) => Math.max(0, Math.min(SEA.length - 1.001, w * (SEA.length - 1)));
export const seaColour = (w) => {
  const i = Math.round(seaIdx(w));
  const [r, g, b] = SEA[i];
  return `rgb(${r},${g},${b})`;
};
