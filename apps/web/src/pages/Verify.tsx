import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, rp, type Receipt } from '../api';
import { useT } from '../i18n';

interface Line {
  at: string;
  hash: string;
  vehicle: string;
  share: number;
}
type Check = { line: Line; ok: boolean; why: string };
interface Result {
  name: string;
  attendant: string | null;
  claimedDigest: string | null;
  digest: string;
  digestOk: boolean;
  checks: Check[];
  total: number;
  skipped: number;
}

const MAX_CHECKS = 200;

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Parse a KARCIS statement CSV: two comment lines, a header, then one payment per line. */
function parse(text: string) {
  const rows = text.split(/\r?\n/);
  const head = rows.find((r) => r.startsWith('# KARCIS income statement')) ?? '';
  const sum = rows.find((r) => r.includes(' digest ')) ?? '';
  const attendant = head.match(/\((attendant-[a-z])\)/)?.[1] ?? null;
  const name = head.match(/statement, ([^(]+) \(/)?.[1]?.trim() ?? 'Unknown';
  const claimedDigest = sum.match(/digest ([0-9a-f]{64})/)?.[1] ?? null;
  const lines: Line[] = rows
    .filter((r) => /^\d{4}-\d\d-\d\dT/.test(r))
    .map((r) => {
      const [at = '', hash = '', vehicle = '', share = ''] = r.split(',');
      return { at, hash, vehicle, share: Number(share) };
    });
  return { name, attendant, claimedDigest, lines };
}

/** A lender checks an attendant's statement: the digest, and each payment against its public receipt. */
export default function VerifyPage() {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [res, setRes] = useState<Result | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function check(text: string) {
    setErr(null);
    setRes(null);
    const p = parse(text);
    if (!p.lines.length && !p.claimedDigest) {
      setErr('This does not look like a KARCIS statement. Download one from an attendant page first.');
      return;
    }
    setBusy(true);
    setProgress(0);
    const digest = await sha256(p.lines.map((l) => l.hash).join('\n'));
    const checks: Check[] = [];
    const todo = p.lines.slice(0, MAX_CHECKS);
    for (const [i, line] of todo.entries()) {
      try {
        const { receipt: r } = await api<{ receipt: Receipt & { deltas?: Record<string, number> } }>(`/receipts/${line.hash}`);
        const onNode = p.attendant ? r.deltas?.[p.attendant] : undefined;
        const why =
          r.status !== 'Success'
            ? `payment status is ${r.status}`
            : r.refunded
              ? 'refunded to the motorist after a report, so it is not income'
              : p.attendant && r.attendant !== p.attendant
              ? `paid to ${r.attendant}, not ${p.attendant}`
              : Number(r.shares.attendant) !== line.share
                ? `receipt says ${rp(Number(r.shares.attendant))}, the statement says ${rp(line.share)}`
                : onNode !== undefined && onNode !== line.share
                  ? `the attendant's node moved ${rp(onNode)}`
                  : 'matches the receipt and the node';
        checks.push({ line, ok: why === 'matches the receipt and the node', why });
      } catch {
        checks.push({ line, ok: false, why: 'no such payment' });
      }
      setProgress(i + 1);
    }
    setRes({
      name: p.name,
      attendant: p.attendant,
      claimedDigest: p.claimedDigest,
      digest,
      digestOk: digest === p.claimedDigest,
      checks,
      total: p.lines.length,
      skipped: Math.max(0, p.lines.length - MAX_CHECKS),
    });
    setBusy(false);
  }

  async function onFile(f: File | undefined) {
    if (f) await check(await f.text());
  }

  async function sample() {
    const r = await fetch('/api/attendant/attendant-a/statement.csv');
    await check(await r.text());
  }

  async function tampered() {
    const r = await fetch('/api/attendant/attendant-a/statement.csv');
    const rows = (await r.text()).split('\n');
    const i = rows.findIndex((x) => /^\d{4}-/.test(x));
    if (i >= 0) rows[i] = rows[i]!.replace(/,(\d+)$/, (_m, n) => `,${Number(n) * 10}`);
    await check(rows.join('\n'));
  }

  const bad = res?.checks.filter((c) => !c.ok) ?? [];
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  const earned = res?.checks.filter((c) => c.ok).reduce((a, c) => a + c.line.share, 0) ?? 0;

  return (
    <div className="stack verify">
      <div>
        <div className="kicker">{L('Untuk pemberi pinjaman atau koperasi', 'For a lender or a cooperative')}</div>
        <h1 className="page-title">{L('Periksa laporan pendapatan', 'Check an income statement')}</h1>
        <p className="lead-app">
          {L(
            'Jukir bisa mengunduh pendapatan 30 hari dari halamannya. Taruh file itu di sini. Halaman ini menghitung ulang digest di browser Anda dan memeriksa setiap pembayaran dengan struk publiknya, jadi baris yang diubah, ditambah atau sudah dikembalikan akan ketahuan. Struk adalah catatan KARCIS tentang apa yang dilaporkan setiap node; pembayaran Fiber terjadi di luar rantai, jadi pemberi pinjaman yang ingin lebih yakin bisa meminta jukir membuka node-nya sendiri untuk dibandingkan.',
            "An attendant can download 30 days of takings from their page. Drop that file here. The page recomputes the digest in your browser and checks every payment against its public receipt, so an edited, added or refunded line shows up. The receipts are KARCIS's record of what each node reported; Fiber payments are off-chain, so a lender who wants more can ask the attendant to open their own node and compare.",
          )}
        </p>
      </div>

      <section className="card stack">
        <label className="verify-drop">
          <input type="file" accept=".csv,text/csv" onChange={(e) => void onFile(e.target.files?.[0])} />
          <span>{L('Pilih file laporan (CSV)', 'Choose a statement CSV')}</span>
        </label>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <button className="btn ghost" disabled={busy} onClick={() => void sample()}>
            {L('Coba laporan Pak Darto', "Try Pak Darto's statement")}
          </button>
          <button className="btn ghost" disabled={busy} onClick={() => void tampered()}>
            {L('Coba yang barisnya diubah', 'Try one with an edited line')}
          </button>
        </div>
        {busy && (
          <div className="small muted" aria-live="polite">
            {L('Memeriksa pembayaran', 'Checking payment')} {progress}…
          </div>
        )}
        {err && <div className="banner bad">{err}</div>}
      </section>

      {res && (
        <section className="card stack" aria-live="polite">
          <div className="row between">
            <h2 className="h-card" style={{ margin: 0 }}>
              {res.name}
              {res.attendant ? ` · ${res.attendant}` : ''}
            </h2>
            <span className={`badge ${res.digestOk && !bad.length ? 'ok' : 'bad'}`}>{res.digestOk && !bad.length ? L('cocok', 'checks out') : L('tidak cocok', 'does not check out')}</span>
          </div>
          <div className="small">
            Digest {res.digestOk ? 'matches' : 'does not match'}: computed <span className="mono">{res.digest.slice(0, 16)}…</span>, the file claims{' '}
            <span className="mono">{res.claimedDigest ? `${res.claimedDigest.slice(0, 16)}…` : 'none'}</span>.
          </div>
          <div className="small">
            {res.checks.length - bad.length} {L('dari', 'of')} {res.checks.length} {L('pembayaran cocok dengan struknya, senilai', 'payments match their receipts, worth')} {rp(earned)}.
            {res.skipped ? ` ${res.skipped} more were not checked (the first ${MAX_CHECKS} are).` : ''}
          </div>
          {bad.length > 0 && (
            <ul className="verify-bad">
              {bad.slice(0, 20).map((c) => (
                <li key={c.line.hash + c.line.at}>
                  <span className="mono">{c.line.hash.slice(0, 12)}…</span> {c.why}.{' '}
                  {c.why !== 'no such payment' && <Link to={`/receipts/${c.line.hash}`}>receipt</Link>}
                </li>
              ))}
            </ul>
          )}
          <div className="small muted">{L('tIDR adalah token uji: ini pembayaran testnet, bukan rupiah.', 'tIDR is a test token: these are testnet payments, not rupiah.')}</div>
        </section>
      )}
    </div>
  );
}
