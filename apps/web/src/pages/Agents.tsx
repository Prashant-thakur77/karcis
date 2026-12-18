import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, rp, useEvents, useLive } from '../api';
import { MockBadge } from '../components';
import { useT, useServerText } from '../i18n';

type Verdict = 'paid' | 'refused' | 'failed' | 'cashout' | 'skip' | 'alert';
interface Entry {
  agent: 'fleet' | 'keeper';
  runId: string;
  verdict: Verdict;
  subject: string | null;
  amount: number | null;
  reason: string;
  paymentHash: string | null;
  at: number;
}
interface Status {
  fleet: { wallet: string; policy: { shiftBudget: number; maxPerStop: number; walletFloor: number }; busy: boolean };
  keeper: { policy: { minCashout: number; minPaymentsLeft: number; walletLow: number }; auto: boolean; everyMs: number; busy: boolean };
  log: Entry[];
}

const VERDICT: Record<Verdict, { label: string; id: string; cls: string }> = {
  paid: { label: 'paid', id: 'dibayar', cls: 'ok' },
  cashout: { label: 'cashed out', id: 'dicairkan', cls: 'ok' },
  refused: { label: 'refused', id: 'ditolak', cls: 'warn' },
  failed: { label: 'failed', id: 'gagal', cls: 'bad' },
  alert: { label: 'alert', id: 'peringatan', cls: 'warn' },
  skip: { label: 'note', id: 'catatan', cls: '' },
};

/** The agents write their reasons in English from a fixed set of sentences; this reads them in Indonesian. */
const REASON_ID: [RegExp, (m: RegExpMatchArray, srv: (s: string) => string) => string][] = [
  [/^Ride started: (\d+) stops, shift budget (Rp[\d.]+), at most (Rp[\d.]+) a stop, wallet floor (Rp[\d.]+)\.$/, (m) => `Perjalanan dimulai: ${m[1]} titik, anggaran shift ${m[2]}, paling banyak ${m[3]} per titik, saldo minimum ${m[4]}.`],
  [/^Unknown parking point: not paying\.$/, () => 'Titik parkir tidak dikenal: tidak membayar.'],
  [/^Tariff (Rp[\d.]+) is above the per-stop limit\.$/, (m) => `Tarif ${m[1]} di atas batas per titik.`],
  [/^Paying would take the shift to (Rp[\d.]+), over its budget of (Rp[\d.]+)\. The rider pays cash or moves on\.$/, (m) => `Membayar akan membuat shift mencapai ${m[1]}, melebihi anggaran ${m[2]}. Pengendara bayar tunai atau lanjut jalan.`],
  [/^Wallet node not reachable: not paying blind\.$/, () => 'Node dompet tidak bisa dihubungi: tidak membayar tanpa melihat saldo.'],
  [/^Wallet holds (Rp[\d.]+); paying would cross the floor of (Rp[\d.]+)\.$/, (m) => `Saldo dompet ${m[1]}; membayar akan melewati batas minimum ${m[2]}.`],
  [/^Could not get a ticket: (.*)$/, (m, srv) => `Tidak bisa mendapat karcis: ${srv(m[1]!)}`],
  [/^Quote rejected: (.*)\.$/, (m) => `Penawaran ditolak: ${m[1]}.`],
  [/^Paid (.+) at (.+?)( in [\d.]+ s)?: attendant (Rp[\d.]+), city (Rp[\d.]+), supervisor (Rp[\d.]+)( \(balances did not match the quote\))?\.$/, (m) =>
    `Membayar ${m[1]} di ${m[2]}${m[3] ? ` dalam ${m[3].replace(/^ in /, '').replace(' s', ' dtk').replace('.', ',')}` : ''}: jukir ${m[4]}, Pemkot ${m[5]}, korlap ${m[6]}${m[7] ? ' (saldo tidak sesuai penawaran)' : ''}.`],
  [/^Payment failed, nothing charged: (.*)$/, (m, srv) => `Pembayaran gagal, tidak ada yang ditagih: ${srv(m[1]!)}`],
  [/^Payment not sent: (.*)$/, (m, srv) => `Pembayaran tidak dikirim: ${srv(m[1]!)}`],
  [/^Ride over: spent (Rp[\d.]+) of (Rp[\d.]+)\.$/, (m) => `Perjalanan selesai: terpakai ${m[1]} dari ${m[2]}.`],
  [/^Attendants hold (.*)\. The city and supervisor can pass back (Rp[\d.]+) now; split in proportion to holdings\.$/, (m) => `Jukir memegang ${m[1]}. Pemkot dan korlap bisa meneruskan kembali ${m[2]} sekarang; dibagi sebanding dengan yang dipegang.`],
  [/^Attendant node or channel not reachable\.$/, () => 'Node atau kanal jukir tidak bisa dihubungi.'],
  [/^No cash-out this round: every fair share is under (Rp[\d.]+) \(room (Rp[\d.]+)\)\.$/, (m) => `Tidak ada pencairan kali ini: setiap bagian adil di bawah ${m[1]} (ruang ${m[2]}).`],
  [/^Cashed out (Rp[\d.]+) to the hub \(bank transfer mocked\)\.$/, (m) => `Mencairkan ${m[1]} ke hub (transfer bank disimulasikan).`],
  [/^Cash-out failed, nothing moved: (.*)$/, (m, srv) => `Pencairan gagal, tidak ada yang berpindah: ${srv(m[1]!)}`],
  [/^Cash-out refused: (.*)$/, (m, srv) => `Pencairan ditolak: ${srv(m[1]!)}`],
  [/^Channel from the city can take only (\d+) more motorbike payments: the city should top it up before the morning\.$/, (m) => `Kanal dari Pemkot hanya bisa menerima ${m[1]} pembayaran motor lagi: Pemkot sebaiknya mengisinya sebelum pagi.`],
  [/^Wallet holds (Rp[\d.]+): a top-up is due \(top-up is mocked\)\.$/, (m) => `Saldo dompet ${m[1]}: perlu isi saldo (isi saldo disimulasikan).`],
];

const time = (t: number) => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' });

/** Agents: a fleet bike that pays parking by itself, and a keeper that refills the route. Every decision is logged with its reason. */
export default function AgentsPage() {
  const { lang } = useT();
  const srv = useServerText();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  const reason = (r: string) => {
    if (lang !== 'id') return r;
    for (const [re, f] of REASON_ID) {
      const m = r.match(re);
      if (m) return f(m, srv);
    }
    return srv(r);
  };
  const { data, reload } = useLive<Status>('/agents', 15_000);
  const [live, setLive] = useState<Entry[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<'fleet' | 'keeper' | null>(null);
  const [budget, setBudget] = useState(6000);
  useEvents((e) => {
    if (e.type === 'agent') setLive((l) => [(e as unknown as { entry: Entry }).entry, ...l].slice(0, 60));
  });

  async function run(which: 'fleet' | 'keeper') {
    setBusy(which);
    setMsg(null);
    try {
      if (which === 'fleet') {
        const r = await api<{ spent: number }>('/agents/fleet/ride', { shiftBudget: budget });
        setMsg(L(`Perjalanan selesai: motor memakai ${rp(r.spent)} dari anggaran shift ${rp(budget)}.`, `Ride over: the bike spent ${rp(r.spent)} of its ${rp(budget)} shift budget.`));
      } else {
        const r = await api<{ room: number; shares: Record<string, number> }>('/agents/keeper/run', {});
        const n = Object.keys(r.shares).length;
        setMsg(
          n
            ? L(`Penjaga membagi ruang ${rp(r.room)} untuk ${n} jukir.`, `Keeper split ${rp(r.room)} of room between ${n} attendant${n > 1 ? 's' : ''}.`)
            : L(`Penjaga berjalan: tidak ada yang layak dicairkan (ruang ${rp(r.room)}).`, `Keeper ran: nothing worth cashing out (room ${rp(r.room)}).`),
        );
      }
    } catch (e) {
      setMsg(srv((e as ApiError).message));
    } finally {
      setBusy(null);
      setLive([]);
      reload();
    }
  }

  async function auto(enabled: boolean) {
    try {
      await api('/agents/keeper/auto', { enabled });
    } catch (e) {
      setMsg((e as ApiError).message);
    }
    reload();
  }

  const seen = new Set<string>();
  const log = [...live, ...(data?.log ?? [])].filter((e) => {
    const k = `${e.runId}|${e.at}|${e.reason}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  return (
    <div className="stack agents">
      <div>
        <div className="kicker">{L('Agen · berbasis aturan, tanpa model bahasa', 'Agents · rule-based, no language model')}</div>
        <h1 className="page-title">{L('Dibayar dan diisi ulang tanpa orang', 'Paid and refilled without a person')}</h1>
        <p className="lead-app">
          {L(
            'Rute Fiber yang sama bisa dipakai perangkat lunak yang membayar sendiri. Motor antar membayar setiap titik dari dompetnya sendiri dalam batas anggaran, dan seorang penjaga mengembalikan uang jukir ke hulu rute agar pembayaran besok punya ruang. Setiap keputusan dicatat beserta alasannya, termasuk penolakan.',
            "The same Fiber route works for software that pays by itself. A delivery bike pays every stop from its own wallet within a budget, and a keeper moves the attendants' money back up the route so tomorrow's payments have room. Each decision is written down with its reason, refusals included.",
          )}
        </p>
      </div>

      <div className="grid agents-grid">
        <section className="card stack agent-card">
          <div className="row between">
            <h2 className="h-card">{L('Motor armada', 'Fleet bike')}</h2>
            <span className="badge">{L('dompet: dompet demo 2', 'wallet: demo wallet 2')}</span>
          </div>
          <ol className="agent-rules">
            <li>
              {L('Membayar paling banyak', 'Pays at most')} <b>{rp(data?.fleet.policy.maxPerStop ?? 2000)}</b>{' '}
              {L('per titik, dan berhenti saat anggaran shift habis.', 'a stop, and stops when the shift budget is spent.')}
            </li>
            <li>
              {L('Tidak pernah membiarkan saldo dompet turun di bawah', 'Never lets the wallet fall below')} {rp(data?.fleet.policy.walletFloor ?? 10_000)}.
            </li>
            <li>
              {L(
                'Memeriksa setiap karcis dulu: tiga bagian harus berjumlah sama dengan tarif dan sesuai pembagian yang diumumkan. Jika tidak, ia menolak.',
                'Checks every ticket first: the three shares must add up to the tariff, and match the published split. Otherwise it refuses.',
              )}
            </li>
            <li>
              {L(
                'Membayar dengan batas biaya yang sama seperti orang, sehingga rute tidak bisa mengambil lebih dari biayanya.',
                'Pays with the same fee cap a person does, so the route cannot take more than the fees.',
              )}
            </li>
          </ol>
          <label className="agent-budget">
            {L('Anggaran shift', 'Shift budget')}
            <select value={budget} onChange={(e) => setBudget(Number(e.target.value))}>
              {[2000, 4000, 6000, 8000].map((b) => (
                <option key={b} value={b}>
                  {rp(b)}
                </option>
              ))}
            </select>
          </label>
          <button className="btn primary big" disabled={busy !== null || data?.fleet.busy} onClick={() => run('fleet')}>
            {busy === 'fleet' ? <span className="spinner" /> : null} {L('Jalankan perjalanan 4 titik', 'Send it on a 4-stop ride')}
          </button>
          <p className="small muted">
            {L(
              'Empat pembayaran testnet sungguhan, masing-masing paling banyak Rp2.000. Dengan anggaran Rp6.000 ia membayar tiga dan menolak yang keempat.',
              'Four real testnet payments of Rp2.000 at most. With a Rp6.000 budget it pays three and refuses the fourth.',
            )}
          </p>
        </section>

        <section className="card stack agent-card">
          <div className="row between">
            <h2 className="h-card">{L('Penjaga likuiditas', 'Liquidity keeper')}</h2>
            <MockBadge>{L('transfer bank disimulasikan', 'bank transfer mocked')}</MockBadge>
          </div>
          <ol className="agent-rules">
            <li>
              {L(
                'Membaca berapa yang dipegang setiap jukir, dan berapa yang bisa diteruskan Pemkot dan korlap kembali ke hub.',
                'Reads what each attendant holds and how much the city and supervisor can pass back to the hub.',
              )}
            </li>
            <li>
              {L(
                'Membagi ruang itu antar jukir sebanding dengan yang mereka pegang, jadi tidak ada yang didahulukan karena untung-untungan.',
                'Splits that room between attendants in proportion to what they hold, so nobody is first in line by luck.',
              )}
            </li>
            <li>
              {L('Melewati pencairan di bawah', 'Skips cash-outs under')} {rp(data?.keeper.policy.minCashout ?? 5000)}.
            </li>
            <li>
              {lang === 'id'
                ? `Memberi peringatan saat sebuah kanal hanya bisa menerima kurang dari ${data?.keeper.policy.minPaymentsLeft ?? 25} pembayaran motor lagi, atau saldo dompet turun di bawah ${rp(data?.keeper.policy.walletLow ?? 20_000)}.`
                : `Alerts when a channel can take fewer than ${data?.keeper.policy.minPaymentsLeft ?? 25} more motorbike payments, or a wallet drops under ${rp(data?.keeper.policy.walletLow ?? 20_000)}.`}
            </li>
          </ol>
          <button className="btn att big" disabled={busy !== null || data?.keeper.busy} onClick={() => run('keeper')}>
            {busy === 'keeper' ? <span className="spinner" /> : null} {L('Jalankan penjaga sekarang', 'Run the keeper now')}
          </button>
          <label className="row small">
            <input type="checkbox" checked={Boolean(data?.keeper.auto)} onChange={(e) => auto(e.target.checked)} />{' '}
            {L(`Jalankan setiap ${Math.round((data?.keeper.everyMs ?? 600_000) / 60_000)} menit`, `Run every ${Math.round((data?.keeper.everyMs ?? 600_000) / 60_000)} minutes`)}
          </label>
        </section>
      </div>

      {msg && (
        <div className="banner info" role="status">
          {msg}
        </div>
      )}

      <section className="card">
        <h2 className="h-card">{L('Catatan keputusan', 'Decision log')}</h2>
        {!log.length && <p className="muted">{L('Belum ada keputusan. Jalankan motor dalam satu perjalanan.', 'No decisions yet. Send the bike on a ride.')}</p>}
        <ul className="agent-log" aria-live="polite">
          {log.map((e) => (
            <li key={`${e.runId}|${e.at}|${e.reason}`} className={`v-${e.verdict}`}>
              <span className="mono tiny">{time(e.at)}</span>
              <span className="agent-who">{e.agent === 'fleet' ? L('Motor armada', 'Fleet bike') : L('Penjaga', 'Keeper')}</span>
              <span className={`badge ${VERDICT[e.verdict].cls}`}>{lang === 'id' ? VERDICT[e.verdict].id : VERDICT[e.verdict].label}</span>
              <span className="agent-reason">
                {e.subject && <b>{e.subject} · </b>}
                {reason(e.reason)}
                {e.paymentHash && (e.verdict === 'paid' || e.verdict === 'failed') && (
                  <>
                    {' '}
                    <Link to={`/receipts/${e.paymentHash}`}>{L('struk', 'receipt')}</Link>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
