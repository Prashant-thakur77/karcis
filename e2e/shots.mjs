// Screenshot key pages for a visual check. Usage: node e2e/shots.mjs [baseUrl] [outDir]
import { chromium } from '@playwright/test';
const base = process.argv[2] ?? 'http://127.0.0.1:8787';
const out = process.argv[3] ?? 'docs/screens';
const pages = [['home', '/'], ['stage', '/stage'], ['pay', '/pay'], ['attendant', '/attendant/attendant-a'], ['city', '/city'], ['receipts', '/receipts'], ['how', '/how'], ['vest', '/vest/SBY-TJN-01']];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
const page = await ctx.newPage();
page.on('console', (m) => m.type() === 'error' && console.log('console error:', m.text()));
for (const [name, path] of pages) {
  await page.goto(base + path, { waitUntil: 'load' }).catch(() => {});
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  console.log('shot', name);
}
await browser.close();
