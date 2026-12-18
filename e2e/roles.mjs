// Role-by-role checks against a running KARCIS (live testnet): what each person needs on day one.
//   CHROME_PATH=... node e2e/roles.mjs https://karcis.prashantthakur.dev [--dispute]
// Pays Rp2.000 once (twice with --dispute). --dispute also files a report and refunds it from the city console,
// which sends three real Fiber payments back to the hub. A fake camera feed is used for the QR scan check.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import QRCode from '../apps/web/node_modules/qrcode/lib/index.js';

const base = process.argv[2] ?? 'http://127.0.0.1:8787';
const withDispute = process.argv.includes('--dispute');
const results = [];
const check = async (name, fn) => {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({ check: name, ok: true, ms: Date.now() - t0, detail: detail ?? '' });
  } catch (e) {
    results.push({ check: name, ok: false, ms: Date.now() - t0, detail: String(e.message).split('\n')[0] });
  }
};

// A fake camera that shows the vest QR for SBY-DRM-03.
const dir = mkdtempSync(join(tmpdir(), 'karcis-cam-'));
await QRCode.toFile(join(dir, 'qr.png'), `${base}/pay?point=SBY-DRM-03`, { width: 480, margin: 4 });
let camera = null;
try {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', join(dir, 'qr.png'), '-vf', 'pad=640:480:(ow-iw)/2:(oh-ih)/2:white,format=yuv420p', '-t', '3', '-r', '10', join(dir, 'qr.y4m')]);
  if (existsSync(join(dir, 'qr.y4m'))) camera = join(dir, 'qr.y4m');
} catch {
  /* no ffmpeg: the camera check is skipped */
}

const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: camera ? ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${camera}`] : [],
});
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] });
const errors = [];
const page = async (path) => {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${path}: ${e.message}`));
  await p.goto(base + path, { waitUntil: 'load' });
  return p;
};

let paidUrl = null;
await check('motorist and attendant see the same match code', async () => {
  const att = await page('/attendant/attendant-a');
  await att.locator('h1').first().waitFor();
  const w = await page('/pay?point=SBY-TJN-01');
  await w.getByRole('button', { name: /Get ticket|Ambil karcis/ }).click();
  await w.getByText(/Ticket valid for|Karcis berlaku/).waitFor({ timeout: 15000 });
  await w.getByRole('button', { name: /^(Pay|Bayar) Rp/ }).click();
  const code = (await w.locator('.match-code').textContent({ timeout: 30000 })).trim();
  const flash = await att.locator('.paid-flash').textContent({ timeout: 15000 });
  if (!flash.includes(code)) throw new Error(`attendant flash "${flash}" lacks ${code}`);
  await w.getByRole('link', { name: /receipt|Struk/i }).first().click();
  await w.locator('.receipt-plain').waitFor();
  paidUrl = new URL(w.url()).pathname;
  return `code ${code}`;
});

await check('attendant opens his own QR full screen', async () => {
  const att = await page('/attendant/attendant-b');
  await att.getByRole('button', { name: /Show my QR|Tunjukkan QR saya/ }).click();
  const name = await att.locator('.qr-sheet .vest').textContent();
  if (!name.includes('Bu Sri') || !name.includes('SBY-BKL-02')) throw new Error(name);
  await att.keyboard.press('Escape');
  if (await att.locator('.qr-sheet').count()) throw new Error('Escape did not close the sheet');
});

await check('vest page never shows someone else’s QR', async () => {
  const v = await page('/vest/attendant-c');
  const t = await v.locator('.vest').textContent({ timeout: 8000 });
  if (!t.includes('SBY-DRM-03')) throw new Error(t);
  await v.goto(base + '/vest/nobody');
  await v.getByText(/No parking point or attendant/).waitFor({ timeout: 8000 });
});

await check('an unknown attendant says not found', async () => {
  const v = await page('/attendant/nobody');
  await v.getByRole('heading', { name: /not found/ }).waitFor({ timeout: 10000 });
});

await check('city editor starts from the split in force and asks before changing it', async () => {
  const c = await page('/city');
  await c.getByRole('button', { name: /This is the split in force/ }).waitFor({ timeout: 10000 });
  await c.getByRole('button', { name: '40/50/10' }).click();
  await c.getByRole('button', { name: 'Review the change' }).click();
  await c.getByRole('alertdialog').waitFor();
  await c.getByRole('button', { name: 'Cancel' }).click();
});

await check('city exports the ledger and daily totals for a date range', async () => {
  const r1 = await ctx.request.get(`${base}/api/city/audit.csv?from=2026-12-01&to=2026-12-31`);
  const r2 = await ctx.request.get(`${base}/api/city/daily.csv?from=2026-12-01&to=2026-12-31`);
  const h1 = (await r1.text()).split('\n')[0];
  const h2 = (await r2.text()).split('\n')[0];
  if (!h1.startsWith('time_wib,time_utc,record') || !h2.startsWith('day_wib,point')) throw new Error(`${h1} | ${h2}`);
});

await check('motorist tops up by a simulated QRIS code and the operator sees the request', async () => {
  const w = await page('/pay');
  await w.getByRole('button', { name: /Isi saldo|Top up/ }).click();
  await w.getByRole('button', { name: 'Rp20.000' }).click();
  await w.getByText(/CONTOH|SAMPLE/).waitFor();
  await w.getByRole('button', { name: /Simulasikan bank|Simulate the bank/ }).click();
  await w.getByText(/diterima bank \(simulasi\)|received the payment \(simulated\)/).waitFor({ timeout: 15000 });
  const o = await page('/operator');
  await o.getByText(/Permintaan isi saldo|Top-up requests/).waitFor({ timeout: 10000 });
  await o.getByText('Rp20.000').first().waitFor({ timeout: 10000 });
});

await check('supervisor sees motorbikes, cars and last payment per point', async () => {
  const s = await page('/supervisor');
  // On a phone the table turns into one card per point, so look for the labelled cells, in either language.
  await s.locator('td[data-label="Motor"]').first().waitFor({ timeout: 10000 });
  await s.locator('td[data-label="Mobil"]').first().waitFor();
  await s.locator('td[data-label="Last paid"], td[data-label="Terakhir bayar"]').first().waitFor();
});

if (camera)
  await check('camera scan of a vest QR opens a ticket for that point', async () => {
    const w = await page('/pay');
    await w.getByRole('button', { name: /Scan vest QR|Pindai QR/ }).click();
    await w.getByText(/Ticket valid for|Karcis berlaku/).waitFor({ timeout: 20000 });
    const k = await w.locator('.ticket .kicker').first().textContent();
    if (k.trim() !== 'SBY-DRM-03') throw new Error(k);
    return (await w.evaluate(() => 'BarcodeDetector' in window)) ? 'native detector' : 'JavaScript decoder';
  });

await check('offline: the attendant screen stays readable and says when it was read', async () => {
  const att = await page('/attendant/attendant-a');
  await att.evaluate(() => navigator.serviceWorker.ready);
  await att.reload({ waitUntil: 'load' });
  await att.locator('h1').first().waitFor();
  await att.waitForTimeout(1500);
  await ctx.setOffline(true);
  try {
    await att.reload();
    await att.locator('h1').first().waitFor({ timeout: 8000 });
    const banner = await att.locator('.net-banner').textContent({ timeout: 8000 });
    if (!/last read|terakhir dibaca/.test(banner)) throw new Error(banner);
  } finally {
    await ctx.setOffline(false);
  }
});

if (withDispute)
  await check('a motorist report is refunded over Fiber from the city console', async () => {
    if (!paidUrl) throw new Error('no paid receipt from the first check');
    const w = await page(paidUrl);
    await w.getByRole('button', { name: /Report a problem/ }).click();
    await w.locator('select').selectOption('charged_twice');
    await w.getByRole('button', { name: /Send/ }).click();
    await w.getByText(/With the city for review/).waitFor({ timeout: 10000 });
    const c = await page('/city');
    await c.getByRole('heading', { name: /Motorist reports/ }).waitFor({ timeout: 10000 });
    await c.getByRole('button', { name: 'Refund' }).first().click();
    const msg = await c.getByText(/Dispute \d+:/).textContent({ timeout: 120000 });
    if (!/Refunded/.test(msg)) throw new Error(msg);
    return msg;
  });

await b.close();
console.table(results);
if (errors.length) console.log('page errors:', errors);
const failed = results.filter((r) => !r.ok).length + errors.length;
console.log(JSON.stringify({ checked: results.length, failed }));
process.exit(failed ? 1 : 0);
