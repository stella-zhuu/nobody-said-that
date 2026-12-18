import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const source = new URL('../', import.meta.url);
const publish = new URL('dist/', source);
await mkdir(publish, { recursive: true });

await Promise.all(['src', 'vendor', 'styles.css', 'pose.css'].map((path) =>
  cp(new URL(path, source), new URL(path, publish), { recursive: true })));

const posePage = await readFile(new URL('pose.html', source), 'utf8');

await Promise.all([
  writeFile(new URL('index.html', publish), posePage),
  writeFile(new URL('pose.html', publish), posePage),
  rm(new URL('text.html', publish), { force: true }),
]);
