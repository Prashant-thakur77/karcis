// End-to-end judge path on real testnet: stage -> get ticket -> pay -> paid -> receipt.
// Usage: node e2e/flow.mjs [baseUrl] [outDir]
import { chromium } from '@playwright/test';
const base = process.argv[2] ?? 'http://127.0.0.1:8787';
const out = process.argv[3] ?? 'docs/screens';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const page = await (await browser.newContext({ viewport: { width: 1360, height: 1000 } })).newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(base + '/stage', { waitUntil: 'load' });
await page.getByRole('button', { name: 'Get ticket' }).click();
await page.getByRole('button', { name: /^Pay Rp/ }).waitFor({ timeout: 30_000 });
await page.screenshot({ path: `${out}/stage-ticket.png` });
const t0 = Date.now();
await page.getByRole('button', { name: /^Pay Rp/ }).click();
await page.getByText('✓ Paid').waitFor({ timeout: 90_000 });
const ms = Date.now() - t0;
await page.waitForTimeout(2500); // let the other phones refresh from the live event
await page.screenshot({ path: `${out}/stage-paid.png`, fullPage: true });
await page.getByRole('link', { name: /Public receipt/ }).first().click();
await page.getByText('KARCIS receipt').waitFor({ timeout: 20_000 });
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/receipt.png`, fullPage: true });
console.log(JSON.stringify({ ok: true, clickToPaidUiMs: ms, consoleErrors: errors }));
await browser.close();
