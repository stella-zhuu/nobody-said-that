// Letterforms drawn on a pixel grid for the booth and its printed strips.
const letters = {
  K: [
    '###.###',
    '.##..#.',
    '.##.#..',
    '.###...',
    '.###...',
    '.##.#..',
    '.##..#.',
    '.##..##',
    '.##..##',
    '###.###',
  ],
  R: [
    '######.',
    '.##..##',
    '.##..##',
    '.##..##',
    '.#####.',
    '.##.#..',
    '.##..#.',
    '.##..##',
    '.##..##',
    '###.###',
  ],
  I: [
    '######',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '..##..',
    '######',
  ],
  L: [
    '####...',
    '.##....',
    '.##....',
    '.##....',
    '.##....',
    '.##....',
    '.##....',
    '.##...#',
    '.##..##',
    '#######',
  ],
  O: [
    '.#####.',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '.#####.',
  ],
  N: [
    '###.###',
    '.##..#.',
    '.###.#.',
    '.###.#.',
    '.#.###.',
    '.#.###.',
    '.#..##.',
    '.#..##.',
    '.#...#.',
    '###..#.',
  ],
};

const word = [...'KRILLION'].map((letter) => letters[letter]);
const gap = 2;
export const WORDMARK_WIDTH = word.reduce((width, letter) => width + letter[0].length + gap, 0) + 2;
export const WORDMARK_HEIGHT = 14;

export function drawWordmark(ctx, left, top, width) {
  const unit = width / WORDMARK_WIDTH;
  ctx.save();
  ctx.translate(left, top);
  ctx.scale(unit, unit * 1.45);

  function ink(dx, dy, color, size = 1) {
    ctx.fillStyle = color;
    let x = 1;
    for (const glyph of word) {
      glyph.forEach((row, y) => {
        for (let col = 0; col < row.length; col++) {
          if (row[col] === '#') ctx.fillRect(x + col + dx, y + 1 + dy, size, size);
        }
      });
      x += glyph[0].length + gap;
    }
  }

  ink(1, 1, '#405470');
  ink(1, 0, '#f17da7');
  ink(-1, -1, '#76d5de', 2);
  ink(0, 0, '#fff6dd');
  ctx.restore();
}
