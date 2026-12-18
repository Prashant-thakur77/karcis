import fs from 'node:fs';
const f = new URL('../dist/cli.js', import.meta.url);
const s = fs.readFileSync(f, 'utf8');
if (!s.startsWith('#!')) fs.writeFileSync(f, '#!/usr/bin/env node\n' + s);
fs.chmodSync(f, 0o755);
