// Writes the list of built JS, CSS and font files into dist/sw.js, so an installed app opens every page offline.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const dist = new URL('../dist/', import.meta.url).pathname;
const files = readdirSync(dist + 'assets')
  .filter((f) => /\.(js|css|woff2)$/.test(f))
  .map((f) => '/assets/' + f)
  .sort();
const version = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 10);
const sw = readFileSync(dist + 'sw.js', 'utf8')
  .replace('const PRECACHE = [];', `const PRECACHE = ${JSON.stringify(files)};`)
  .replaceAll('__BUILD__', version);
writeFileSync(dist + 'sw.js', sw);
console.log(`service worker: ${files.length} files, build ${version}`);
