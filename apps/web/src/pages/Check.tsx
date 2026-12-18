import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, rp } from '../api';
import { useT, useServerText } from '../i18n';

type Status = 'pass' | 'warn' | 'fail';
interface Check {
  id: string;
  claim: string;
  how: string;
  status: Status;
  detail: string;
  evidence?: { label: string; href: string }[];
}
interface Report {
  at: string;
  tookMs: number;
  passed: number;
  total: number;
  split: { version: number; attendant: number; city: number; supervisor: number };
  payments: number;
  checks: Check[];
}
interface Paid {
  ok?: boolean;
  status?: string;
  paymentHash: string;
  payToSuccessMs?: number;
  scanToPaidMs?: number;
  deltas?: Record<string, number>;
  error?: string;
}

const WORD: Record<Status, string> = { pass: 'Holds', warn: 'Check', fail: 'Fails' };
const WORD_ID: Record<Status, string> = { pass: 'Terbukti', warn: 'Periksa', fail: 'Gagal' };

/** Indonesian for each check's claim and method, by check id. The server's English stays the reference. */
const CLAIM_ID: Record<string, [string, string]> = {
  nodes: ['Delapan node Fiber terpisah menyala, satu per peran, masing-masing dengan kuncinya sendiri.', 'Menanyakan kunci publik setiap node lewat JSON-RPC (node_info).'],
  route: ['Rute pembayaran terbuka dari ujung ke ujung: hub → korlap → Pemkot → setiap jukir.', 'Membaca list_channels di setiap node dan mengambil kanal maju yang berstatus ChannelReady.'],
  rates: ['Tarif biaya di node sama dengan pembagian yang berlaku, dibulatkan ke bawah.', 'Membaca tlc_fee_proportional_millionths pada korlap→Pemkot dan Pemkot→jukir lalu membandingkannya dengan pembagian yang berlaku.'],
  package: ['Paket fiber-split yang diterbitkan memberi tarif yang sama dengan yang dipakai node.', 'Menjalankan planSplit dari paket npm untuk Rp2.000 dengan pembagian saat ini.'],
  chain: ['Kanal-kanal rute didanai di CKB testnet.', 'Mencari transaksi pendanaan setiap kanal di RPC publik CKB testnet (get_transaction).'],
  exact: ['Setiap pembayaran terbaru terbagi pas, dan tidak ada yang membayar lebih dari tarif.', 'Menjumlahkan ulang bagian dari struk sukses terbaru dan membandingkan perubahan saldo pembayar dengan tarif.'],
  speed: ['Jukir dibayar dalam waktu kurang dari satu detik.', 'Median waktu pindai sampai dibayar dari struk sukses terbaru, diukur oleh API.'],
  private: ['RPC node bersifat privat: hanya mendengarkan di 127.0.0.1.', 'Membaca rpc.listening_addr dari konfigurasi setiap node di server.'],
};
const DETAIL_ID: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^(\d+) of 8 online, (\d+) distinct public keys\.$/, (m) => `${m[1]} dari 8 menyala, ${m[2]} kunci publik berbeda.`],
  [/^All (\d+) channels ready with liquidity\.$/, (m) => `Semua ${m[1]} kanal siap dan berisi likuiditas.`],
  [/^All (\d+) channels ready; needs a refill: (.*)\.$/, (m) => `Semua ${m[1]} kanal siap; perlu diisi ulang: ${m[2]}.`],
  [/^Missing: (.*)\.$/, (m) => `Tidak ada: ${m[1]}.`],
  [/^Mismatch, usually a split change still propagating: (.*)\.$/, (m) => `Tidak cocok, biasanya karena perubahan pembagian masih menyebar: ${m[1]}.`],
  [/^Split v(\d+) \(([\d/]+)\): supervisor (\d+) ppm, city (\d+) ppm(?:, (\d+) attendant\(s\) in quota mode at 0)?\.$/, (m) =>
    `Pembagian v${m[1]} (${m[2]}): korlap ${m[3]} ppm, Pemkot ${m[4]} ppm${m[5] ? `, ${m[5]} jukir dalam mode kuota di 0` : ''}.`],
  [/^fiber-split: (\d+) \/ (\d+) ppm, invoice Rp([\d.,]+), (exact|not exact)\.$/, (m) => `fiber-split: ${m[1]} / ${m[2]} ppm, invoice Rp${m[3]}, ${m[4] === 'exact' ? 'pas' : 'tidak pas'}.`],
  [/^(\d+) of (\d+) funding transactions committed on chain\.$/, (m) => `${m[1]} dari ${m[2]} transaksi pendanaan sudah tercatat di chain.`],
  [/^(\d+) of (\d+) latest payments exact to the rupiah, (\d+) overcharged\.$/, (m) => `${m[1]} dari ${m[2]} pembayaran terbaru pas sampai rupiah, ${m[3]} kelebihan tagih.`],
  [/^No payments yet\.$/, () => 'Belum ada pembayaran.'],
  [/^No timed payments yet\.$/, () => 'Belum ada pembayaran yang diukur waktunya.'],
  [/^Median ([\d.]+) s over (\d+) payments\.$/, (m) => `Median ${m[1]!.replace('.', ',')} dtk dari ${m[2]} pembayaran.`],
  [/^(\d+) of 8 nodes bind RPC to 127\.0\.0\.1\.$/, (m) => `${m[1]} dari 8 node mengikat RPC ke 127.0.0.1.`],
  [/^Could not run: (.*)$/, (m) => `Tidak bisa dijalankan: ${m[1]}`],
];
const BADGE: Record<Status, string> = { pass: 'ok', warn: 'warn', fail: 'bad' };
const ORIGIN = typeof window === 'undefined' ? 'https://karcis.prashantthakur.dev' : window.location.origin;

/** Re-tests the project's main claims live, against the nodes, the chain and the receipts. */
export default function CheckPage() {
  const { lang } = useT();
  const srv = useServerText();
  const id = lang === 'id';
  const L = (i: string, en: string) => (id ? i : en);
  const detail = (d: string) => {
    if (!id) return d;
    for (const [re, f] of DETAIL_ID) {
      const m = d.match(re);
      if (m) return f(m);
    }
    return d;
  };
  const [rep, setRep] = useState<Report | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState(false);
  const [paid, setPaid] = useState<Paid | null>(null);

  const run = useCallback(async (fresh = false) => {
    setBusy(true);
    setErr(null);
    try {
      setRep(await api<Report>(`/v1/selfcheck${fresh ? '?fresh=1' : ''}`));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void run();
  }, [run]);

  async function payNow() {
    setPaying(true);
    setPaid(null);
    try {
      const scan = await api<{ paymentHash: string }>('/scan', { pointId: 'SBY-TJN-01', vehicleClass: 'motorbike' });
      const r = await api<Paid>('/pay', { paymentHash: scan.paymentHash, persona: 'motorist-1' });
      setPaid(r);
      await run(true);
    } catch (e) {
      setPaid({ paymentHash: '', error: (e as Error).message });
    } finally {
      setPaying(false);
    }
  }

  return (
    <div className="stack chk">
      <div>
        <div className="kicker">{L('Periksa sendiri', 'Check it yourself')}</div>
        <h1 className="page-title">{L('Setiap klaim utama, diuji ulang sekarang', 'Every main claim, tested again right now')}</h1>
        <p className="lead-app">
          {L(
            'Halaman ini tidak menampilkan angka dari uji coba saya. Setiap kali dibuka, server bertanya ke delapan node Fiber, sebuah RPC publik CKB testnet dan struk yang tersimpan, lalu melaporkan hasilnya. Setiap baris menyebut cara pemeriksaannya. Lakukan pembayaran sendiri dan pemeriksaan berjalan lagi dengan pembayaran itu.',
            "This page doesn't show numbers from my test runs. Each time you open it, the server asks the eight Fiber nodes, a public CKB testnet RPC and the stored receipts, and reports what it finds. Each line says how it was checked. Make a payment of your own and the checks run again with it included.",
          )}
        </p>
      </div>

      <section className="card stack" aria-live="polite" aria-busy={busy}>
        <div className="chk-head">
          <div>
            <div className="chk-score">
              {rep ? (
                <>
                  <b>{rep.passed}</b> {L(`dari ${rep.total} terbukti`, `of ${rep.total} hold`)}
                </>
              ) : busy ? (
                L('Memeriksa…', 'Checking…')
              ) : (
                '—'
              )}
            </div>
            {rep && (
              <div className="small muted">
                {id
                  ? `Diperiksa ${new Date(rep.at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' })} WIB dalam ${rep.tookMs} ms · pembagian v${rep.split.version}: jukir ${rep.split.attendant}%, Pemkot ${rep.split.city}%, korlap ${rep.split.supervisor}% · ${rep.payments} pembayaran sejauh ini`
                  : `Checked ${new Date(rep.at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' })} WIB in ${rep.tookMs} ms · split v${rep.split.version}: attendant ${rep.split.attendant}%, city ${rep.split.city}%, supervisor ${rep.split.supervisor}% · ${rep.payments} payments so far`}
              </div>
            )}
          </div>
          <div className="row-btns">
            <button className="btn ghost" onClick={() => run(true)} disabled={busy}>
              {busy ? L('Memeriksa…', 'Checking…') : L('Jalankan pemeriksaan lagi', 'Run the checks again')}
            </button>
            <button className="btn primary" onClick={payNow} disabled={paying}>
              {paying ? L('Membayar di testnet…', 'Paying on testnet…') : L('Bayar Rp2.000 sekarang, lalu periksa ulang', 'Pay Rp2.000 now, then re-check')}
            </button>
          </div>
        </div>

        {err && (
          <p className="badge bad">
            {L('Pemeriksaan tidak bisa berjalan:', 'The check could not run:')} {srv(err)}
          </p>
        )}

        {paid && (
          <div className={`chk-paid ${paid.error ? 'bad' : ''}`}>
            {paid.error ? (
              <>
                {L('Pembayaran ditolak, tidak ada yang ditagih:', 'Payment refused, nothing charged:')} {srv(paid.error)}
              </>
            ) : (
              <>
                {id
                  ? `Dibayar di testnet dalam ${((paid.payToSuccessMs ?? 0) / 1000).toFixed(2).replace('.', ',')} dtk. Jukir menerima ${rp(paid.deltas?.['attendant-a'] ?? 0)}, Pemkot ${rp(paid.deltas?.city ?? 0)} dan korlap ${rp(paid.deltas?.supervisor ?? 0)}, dibaca ulang dari node mereka.`
                  : `Paid on testnet in ${((paid.payToSuccessMs ?? 0) / 1000).toFixed(2)} s. The attendant got ${rp(paid.deltas?.['attendant-a'] ?? 0)}, the city ${rp(paid.deltas?.city ?? 0)} and the supervisor ${rp(paid.deltas?.supervisor ?? 0)}, read back from their nodes.`}{' '}
                <Link to={`/receipts/${paid.paymentHash}`}>{L('Buka struknya', 'Open its receipt')}</Link>
              </>
            )}
          </div>
        )}

        <ol className="chk-list">
          {(rep?.checks ?? []).map((c) => (
            <li key={c.id} className={`chk-item ${c.status}`}>
              <span className={`badge ${BADGE[c.status]}`}>{id ? WORD_ID[c.status] : WORD[c.status]}</span>
              <div>
                <div className="chk-claim">{id && CLAIM_ID[c.id] ? CLAIM_ID[c.id]![0] : c.claim}</div>
                <div className="chk-detail">{detail(c.detail)}</div>
                <div className="small muted">
                  {L('Cara:', 'How:')} {id && CLAIM_ID[c.id] ? CLAIM_ID[c.id]![1] : c.how}
                </div>
                {c.evidence?.length ? (
                  <div className="chk-ev small">
                    {c.evidence.map((e) =>
                      e.href.startsWith('/') ? (
                        <Link key={e.href} to={e.href}>
                          {e.label}
                        </Link>
                      ) : (
                        <a key={e.href} href={e.href} target="_blank" rel="noreferrer">
                          {e.label}
                        </a>
                      ),
                    )}
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="card stack" aria-labelledby="yours">
        <h2 className="h-card" id="yours" style={{ margin: 0 }}>
          {L('Jalankan dari komputer Anda sendiri', 'Run it from your own machine')}
        </h2>
        <p className="small">
          {L(
            'Laporan yang sama tersedia sebagai JSON publik, terbuka untuk origin mana pun, jadi bisa dipakai dalam skrip atau dibandingkan dengan dokumentasi:',
            'The same report is public JSON, open to any origin, so you can script it or compare it with the docs:',
          )}
        </p>
        <pre className="dev-code">{`curl ${ORIGIN}/api/v1/selfcheck`}</pre>
        <p className="small">
          {L('Setiap rute publik dijelaskan di', 'Every public route is described in')} <a href={`${ORIGIN}/api/v1/openapi.json`}>OpenAPI</a>.{' '}
          {L('Angka dari uji coba lengkap, termasuk yang gagal, ada di', 'The numbers from the full test runs, including the ones that went wrong, are on')}{' '}
          <Link to="/proof">{L('Terukur', 'Measured')}</Link>
          {L(', dan setiap laporan yang diunduh jukir bisa diperiksa baris demi baris di', ', and each statement an attendant downloads can be checked line by line on')}{' '}
          <Link to="/verify">{L('Cek laporan', 'Check a statement')}</Link>.
        </p>
        <p className="small muted">
          {L(
            'Yang tidak bisa ditunjukkan di sini: tIDR adalah token uji, bukan rupiah; isi saldo dan transfer bank setelah pencairan disimulasikan; dan kedelapan node berjalan di satu server, jadi operator bisa memakai kunci mana pun.',
            "What this can't show: tIDR is a test token, not rupiah; top-ups and the bank transfer after a cash-out are simulated; and all eight nodes run on one server, so the operator could use any key.",
          )}
        </p>
      </section>
    </div>
  );
}
