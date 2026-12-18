// Every route at phone and desktop size: loads, one h1, no console errors, no page-wide horizontal scroll,
// keyboard focus visible, and no serious or critical axe-core accessibility violations.
// Usage: node e2e/routes.mjs [baseUrl] [--lang id]   (--lang id runs every page in Indonesian)
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const args = process.argv.slice(2);
const li = args.indexOf('--lang');
const lang = li >= 0 ? args.splice(li, 2)[1] : null;
const base = args[0] ?? 'http://127.0.0.1:8787';
const axe = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const ROUTES = ['/', '/how', '/proof', '/about', '/stage', '/pay', '/receipts', '/agents', '/verify', '/uses', '/developers', '/check', '/network', '/impact', '/vest/SBY-TJN-01', '/city', '/supervisor', '/operator', '/attendant/attendant-a', '/nope'];
const SIZES = { phone: { width: 360, height: 780 }, desktop: { width: 1440, height: 900 } };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const rows = [];
let failed = 0;
for (const [size, viewport] of Object.entries(SIZES)) {
  const ctx = await browser.newContext({ viewport });
  if (lang) await ctx.addInitScript((l) => localStorage.setItem('karcis-lang', l), lang);
  for (const route of ROUTES) {
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    const res = await page.goto(base + route, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    await page.locator('h1').first().waitFor({ timeout: 8000 }).catch(() => {});
    const h1 = await page.locator('h1').count();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const e = document.activeElement; if (!e || e === document.body) return 'none';
      const s = getComputedStyle(e); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 ? 'visible' : s.boxShadow !== 'none' ? 'visible' : 'hidden';
    });
    await page.addScriptTag({ content: axe });
    const v = await page.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations
      .filter((x) => x.impact === 'serious' || x.impact === 'critical').map((x) => `${x.id}(${x.nodes.length})`));
    const ok = res.status() === 200 && h1 === 1 && errors.length === 0 && overflow <= 0 && focus === 'visible' && v.length === 0;
    if (!ok) failed++;
    rows.push({ size, route, status: res.status(), h1, overflow, focus, axe: v.join(' ') || 'none', errors: errors.length, ok });
    await page.close();
  }
  await ctx.close();
}
await browser.close();
console.table(rows);
console.log(JSON.stringify({ checked: rows.length, failed }));
process.exit(failed ? 1 : 0);
