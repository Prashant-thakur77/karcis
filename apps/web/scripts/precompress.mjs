// Writes .br and .gz next to each text asset in dist, so the API can serve them pre-compressed.
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync, constants } from 'node:zlib';

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
let n = 0;
for (const f of walk(new URL('../dist', import.meta.url).pathname)) {
  if (!/\.(js|css|html|svg|json)$/.test(f)) continue;
  const buf = readFileSync(f);
  if (buf.length < 1024) continue;
  writeFileSync(f + '.br', brotliCompressSync(buf, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }));
  writeFileSync(f + '.gz', gzipSync(buf, { level: 9 }));
  n++;
}
console.log(`precompressed ${n} files`);
