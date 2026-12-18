import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const source = new URL('../', import.meta.url);
const publish = new URL('dist/', source);
await mkdir(publish, { recursive: true });

await Promise.all(['src', 'vendor', 'styles.css', 'pose.css'].map((path) =>
  cp(new URL(path, source), new URL(path, publish), { recursive: true })));

const posePage = (await readFile(new URL('pose.html', source), 'utf8'))
  .replace('<a href="/">Text booth</a>', '<a href="/text">Text booth</a>');

await Promise.all([
  writeFile(new URL('index.html', publish), posePage),
  writeFile(new URL('pose.html', publish), posePage),
  cp(new URL('index.html', source), new URL('text.html', publish)),
]);
