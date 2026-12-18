/**
 * Every measured number in judge-facing text is wrapped in a marker:
 *   <!--k:headline.median_s-->0.42<!--/k-->        (Markdown)
 *   {/*k:headline.median_s*\/}                      (not used in TSX; the site reads /api/results live)
 * This tool checks each marked value against measure/results.json and fails on
 * any mismatch or unknown key. With --fix it rewrites the values in place.
 *
 * Formatting: keys ending in _s -> 2 decimals; _ms -> whole ms; rate -> percent with
 * 1 decimal; *_ckb -> 1 decimal; *_usd -> 2 decimals; integers -> en-US grouping.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const FILES = ['README.md', 'submission/quest2.md', 'submission/quest3.md', 'submission/video-script.md', 'docs/testing.md'];
const results = JSON.parse(readFileSync('measure/results.json', 'utf8'));
const fix = process.argv.includes('--fix');

function get(path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[/^\d+$/.test(k) ? Number(k) : k]), results);
}

export function format(key: string, v: unknown): string {
  if (typeof v !== 'number') return String(v);
  if (/rate$|_rate$/.test(key)) return `${(v * 100).toFixed(1).replace(/\.0$/, '')}%`;
  if (/_s$/.test(key)) return v.toFixed(2);
  if (/_ms$/.test(key)) return Math.round(v).toLocaleString('en-US');
  if (/_ckb/.test(key)) return v.toLocaleString('en-US', { maximumFractionDigits: 1 });
  if (/_usd/.test(key)) return v.toFixed(2);
  return Number.isInteger(v) ? v.toLocaleString('en-US') : String(v);
}

const re = /<!--k:([\w.]+)-->(.*?)<!--\/k-->/g;
let bad = 0;
let checked = 0;
for (const f of FILES) {
  if (!existsSync(f)) continue;
  const text = readFileSync(f, 'utf8');
  const next = text.replace(re, (_m, key: string, shown: string) => {
    checked++;
    const v = get(key);
    if (v === undefined) {
      console.error(`${f}: unknown key ${key}`);
      bad++;
      return _m;
    }
    const want = format(key, v);
    if (want !== shown) {
      if (!fix) console.error(`${f}: ${key} shows "${shown}", results.json says "${want}"`);
      bad += fix ? 0 : 1;
    }
    return `<!--k:${key}-->${want}<!--/k-->`;
  });
  if (fix && next !== text) writeFileSync(f, next);
}
console.log(`${checked} marked numbers checked${fix ? ' and refreshed' : ''}; ${bad} problems`);
process.exit(bad ? 1 : 0);
