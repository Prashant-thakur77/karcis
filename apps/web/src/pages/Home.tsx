import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import { computeSplit, SPLITS, TARIFFS } from '@karcis/fee-math';
import { api, rp, useLive, type Config, type Receipt } from '../api';
import { Motorbike, Perf, Stamp, Ticket } from '../art';
import { Lines, reduced, useReveal } from '../shell';
import { secs, useResults, type Results } from '../results';
import { useServerText, useT } from '../i18n';

const POINT = { id: 'SBY-TJN-01', street: 'Jl. Tunjungan', attendant: 'Pak Darto' };

/** "1.07 s" becomes "1,07 dtk" for Indonesian text. */
const idSecs = (t: string) => t.replace(/(\d)\.(\d)/g, '$1,$2').replace(/ s$/, ' dtk');

interface ScanResp {
  paymentHash: string;
  tariff: number;
  shares: { attendant: number; city: number; supervisor: number; hub: number };
}
interface PayResp {
  ok: boolean;
  status: string;
  humanError?: string;
  error?: string;
  scanToPaidMs?: number;
  receipt: Receipt;
}
type TearState =
  | { k: 'idle' }
  | { k: 'tearing' }
  | { k: 'paid'; receipt: Receipt; ms: number | null }
  | { k: 'refused'; message: string };

/** Hero: the ticket on the pad. Tearing it pays Rp2.000 on testnet from the demo wallet; the split lands as stamps. */
function Hero({ results, serial }: { results: Results | null; serial: number }) {
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  const serverText = useServerText();
  const [st, setSt] = useState<TearState>({ k: 'idle' });
  const pad = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLElement>(null);
  const median = results?.headline?.median_s;

  useEffect(() => {
    const el = root.current;
    if (!el || reduced()) return;
    const ctx = gsap.context(() => {
      gsap.from('.hero-title .ln > span', { yPercent: 112, duration: 0.9, ease: 'expo.out', stagger: 0.07, delay: 0.1 });
      gsap.from('.hero-copy > *', { y: 24, duration: 0.7, ease: 'expo.out', stagger: 0.06, delay: 0.2 });
      gsap.from('.pad .kticket.top', { y: -260, rotation: 14, duration: 0.5, ease: 'power4.in', delay: 0.35 });
      gsap.from('.pad .kticket.top', { scaleY: 0.96, duration: 0.4, ease: 'back.out(3)', delay: 0.85, transformOrigin: '50% 100%' });
    }, el);
    return () => ctx.revert();
  }, []);

  async function tear() {
    if (st.k === 'tearing') return;
    setSt({ k: 'tearing' });
    const body = pad.current?.querySelector('.kticket.top .kticket-body');
    const flight =
      body && !reduced()
        ? gsap.timeline().to(body, { y: -40, rotation: -3, duration: 0.12, ease: 'power2.out' }).to(body, { y: -900, x: 260, rotation: 28, duration: 0.7, ease: 'expo.in' })
        : null;
    try {
      const scan = await api<ScanResp>('/scan', { pointId: POINT.id, vehicleClass: 'motorbike' });
      const pay = await api<PayResp>('/pay', { paymentHash: scan.paymentHash, persona: 'motorist-1' });
      await flight;
      if (pay.ok) setSt({ k: 'paid', receipt: pay.receipt, ms: pay.receipt.scanToPaidMs ?? pay.scanToPaidMs ?? null });
      else setSt({ k: 'refused', message: pay.humanError ?? pay.error ?? pay.status });
    } catch (e) {
      await flight;
      setSt({ k: 'refused', message: (e as Error).message });
    }
  }
  function reset() {
    const body = pad.current?.querySelector('.kticket.top .kticket-body');
    if (body) gsap.set(body, { clearProps: 'all' });
    setSt({ k: 'idle' });
  }

  useEffect(() => {
    if (st.k !== 'paid' && st.k !== 'refused') return;
    const stamps = pad.current?.querySelectorAll('.land');
    if (!stamps || reduced()) return;
    gsap.fromTo(
      stamps,
      { scale: 2.2, opacity: 0 },
      { scale: 1, opacity: 1, duration: 0.16, ease: 'power4.in', stagger: 0.18, onComplete: () => void 0 },
    );
  }, [st.k]);

  const r = st.k === 'paid' ? st.receipt : null;
  return (
    <section className="hero2" ref={root}>
      <div className="hero2-grid">
        <div>
          <p className="eyebrow">{L('Parkir tepi jalan Surabaya · Fiber Network di testnet CKB', 'Surabaya street parking · Fiber Network on CKB testnet')}</p>
          <h1 className="hero-title" aria-label={L('Rp2.000. Terbagi sebelum dia pergi.', 'Rp2.000. Split before he drives off.')}>
            <Lines>{lang === 'id' ? ['Rp2.000.', 'Terbagi sebelum', 'dia pergi.'] : ['Rp2.000.', 'Split before', 'he drives off.']}</Lines>
          </h1>
          <div className="hero-copy">
            {lang === 'id' ? (
              <p className="hero-lead">
                Pengendara memindai kode di rompi jukir. Satu pembayaran Fiber terbagi dalam perjalanannya:{' '}
                <b className="lead-num">{median ? `${median.toFixed(2).replace('.', ',')} dtk` : '· · ·'}</b> kemudian, Pak Darto sudah memegang bagiannya di node miliknya sendiri, sementara Pemkot dan korlapnya menyimpan bagian mereka sebagai biaya routing. Saat ini dia menunggu sampai sehari.
              </p>
            ) : (
            <p className="hero-lead">
              A motorist taps the code on the attendant&apos;s vest. One Fiber payment splits on its way: Pak Darto holds his share on his own node{' '}
              <b className="lead-num">{median ? `${median.toFixed(2)} s` : '· · ·'}</b> later, and the city and his supervisor keep theirs as routing fees. Today he waits up to a day.
            </p>
            )}
            <p className="hero-note">
              {lang === 'id' ? (
                'Demo testnet: node setiap pihak punya kuncinya sendiri, dan kedelapan node berjalan di satu server. tIDR dipakai sebagai pengganti rupiah.'
              ) : (
                <>
              Testnet demo: each party&apos;s node has its own key, and all eight run on one server. tIDR stands in for rupiah.
                </>
              )}
            </p>
            <div className="hero-ctas">
              <Link to="/stage" className="cta-ink" viewTransition>
                {L('Coba demo 60 detik', 'Try the 60-second demo')} <span aria-hidden="true">→</span>
              </Link>
              <Link to="/receipts" className="cta-line" viewTransition>
                {L('Baca struk asli', 'Read a real receipt')}
              </Link>
            </div>
          </div>
        </div>

        <div className="pad" ref={pad}>
          <div className="pad-sheet">
          <div className="pad-stack" aria-hidden="true" />
          {st.k === 'idle' || st.k === 'tearing' ? (
            <Ticket className="top" tariff={2000} vehicle="motorbike" point={POINT.id} street={POINT.street} attendant={POINT.attendant} serial={serial + 1} />
          ) : (
            <div className="landed" aria-live="polite">
              {r ? (
                <>
                  <Stamp className="land" color="var(--att)" rotate={-7} sub={L('Pak Darto · jukir', 'Pak Darto · attendant')}>
                    {rp(r.shares.attendant)}
                  </Stamp>
                  <Stamp className="land" color="var(--city)" rotate={5} sub="Kota Surabaya · city">
                    {rp(r.shares.city)}
                  </Stamp>
                  <Stamp className="land" color="var(--sup)" rotate={-3} sub="Koordinator · supervisor">
                    {rp(r.shares.supervisor)}
                  </Stamp>
                  <p className="landed-note">
                    {lang === 'id' ? (
                      <>Lunas di testnet{st.k === 'paid' && st.ms ? ` dalam ${(st.ms / 1000).toFixed(2).replace('.', ',')} dtk` : ''}.</>
                    ) : (
                      <>
                    Paid on testnet{st.k === 'paid' && st.ms ? ` in ${(st.ms / 1000).toFixed(2)} s` : ''}.
                      </>
                    )}{' '}
                    <Link to={`/receipts/${r.paymentHash}`} viewTransition>
                      {L('Buka struknya →', 'Open its receipt →')}
                    </Link>
                  </p>
                </>
              ) : (
                <>
                  <Stamp className="land" color="var(--red)" rotate={-6} sub={L('tidak ada yang ditagih', 'nothing was charged')}>
                    DITOLAK
                  </Stamp>
                  <p className="landed-note">{st.k === 'refused' ? serverText(st.message) : ''}</p>
                </>
              )}
            </div>
          )}
          </div>
          <div className="pad-actions">
            {st.k === 'idle' || st.k === 'tearing' ? (
              <button className="tear-btn" onClick={tear} disabled={st.k === 'tearing'}>
                {st.k === 'tearing' ? L('Membayar di testnet…', 'Paying on testnet…') : L('Sobek untuk bayar Rp2.000', 'Tear to pay Rp2.000')}
              </button>
            ) : (
              <button className="tear-btn ghost" onClick={reset}>
                {L('Sobek satu lagi', 'Tear another')}
              </button>
            )}
            {lang === 'id' ? (
              <span className="pad-note">
                Pembayaran sungguhan dari dompet demo yang berjalan di server. <span className="mock">disimulasikan</span> tIDR dipakai sebagai pengganti rupiah.
              </span>
            ) : (
            <span className="pad-note">
              A real payment from a hosted demo wallet. <span className="mock">mocked</span> tIDR stands in for rupiah.
            </span>
            )}
          </div>
        </div>
      </div>
      <div className="versus-strip">
        <div>
          <span className="vs-label">{L('Sekarang, lewat transfer bank', 'Today, by bank transfer')}</span>
          <b>{L('hingga 24 jam', 'up to 24 h')}</b>
          <span>{L('setelah uangnya ada di dinas (kepala dinas, 1 Sep 2026)', 'after the agency holds it (agency head, 1 Sep 2026)')}</span>
        </div>
        <div>
          <span className="vs-label">{L('Dengan KARCIS', 'With KARCIS')}</span>
          <b>{median ? L(`${median.toFixed(2).replace('.', ',')} dtk`, `${median.toFixed(2)} s`) : '…'}</b>
          <span>
            {results?.headline
              ? L(`median dari ${results.headline.n} pembayaran testnet, dari ketuk sampai saldo masuk`, `median of ${results.headline.n} testnet payments, tap to balance`)
              : L('terukur di testnet', 'measured on testnet')}
          </span>
        </div>
      </div>
    </section>
  );
}

/** ROUTE: the four hops, each saying what it keeps. */
function Route({ config }: { config: Config | null }) {
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  const loc = lang === 'id' ? 'id-ID' : 'en';
  const split = config?.split ?? SPLITS.plan2026;
  const s = useMemo(() => computeSplit(TARIFFS.motorbike, { city: split.city, attendant: split.attendant, supervisor: split.supervisor }), [split.city, split.attendant, split.supervisor]);
  const [on, setOn] = useState(0);
  const ref = useReveal();
  const hops = [
    { who: L('Pengendara', 'Motorist'), what: L(`membayar ${rp(s.total)} dari kanal satu arah prabayar`, `pays ${rp(s.total)} from a prepaid one-way channel`), keep: '−' + rp(s.total), c: 'var(--paper)' },
    { who: 'Hub', what: L('operatornya; meneruskan dengan biaya 0', 'the operator; forwards at fee 0'), keep: rp(s.fees.hub), c: 'var(--ink-3)' },
    { who: L('Korlap', 'Supervisor'), what: L(`meneruskan dengan tarif ${s.supervisorRate.toLocaleString(loc)} ppm dan menyimpan biayanya`, `forwards at ${s.supervisorRate.toLocaleString(loc)} ppm and keeps the fee`), keep: rp(s.fees.supervisor), c: 'var(--sup-soft)' },
    { who: L('Pemkot', 'City'), what: L(`meneruskan dengan tarif ${s.cityRate.toLocaleString(loc)} ppm dan menyimpan biayanya`, `forwards at ${s.cityRate.toLocaleString(loc)} ppm and keeps the fee`), keep: rp(s.fees.city), c: '#7fd4ad' },
    { who: L('Jukir', 'Attendant'), what: L('tagihannya dibayar ke node miliknya sendiri', 'his own node is paid the invoice'), keep: rp(s.attendant), c: 'var(--vest)' },
  ];
  useEffect(() => {
    if (reduced()) return;
    const t = setInterval(() => setOn((o) => (o + 1) % hops.length), 1400);
    return () => clearInterval(t);
  }, [hops.length]);
  return (
    <section className="ch ch-ink" ref={ref as React.RefObject<HTMLElement>}>
      <h2 className="giant" data-rise>
        <Lines>{lang === 'id' ? ['Rute'] : ['Route']}</Lines>
      </h2>
      <div className="route2">
        {lang === 'id' ? (
          <p className="ch-lead" data-rise>
            Satu pembayaran, empat lompatan. Setiap node di tengah menyimpan biaya routing, dan biaya itu <i>adalah</i> bagiannya. Satu pembayaran membayar ketiganya, atau tidak ada yang dibayar.
          </p>
        ) : (
        <p className="ch-lead" data-rise>
          One payment, four hops. Each node in the middle keeps a routing fee, and the fee <i>is</i> its share. One payment pays all three, or nobody.
        </p>
        )}
        <ol className="hops" onMouseLeave={() => void 0}>
          {hops.map((h, i) => (
            <li key={h.who} className={i === on ? 'on' : i < on ? 'past' : ''} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} tabIndex={0}>
              <span className="hop-dot" style={{ background: h.c }} />
              <span className="hop-who">{h.who}</span>
              <span className="hop-what">{h.what}</span>
              <span className="hop-keep">{h.keep}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** A sentence that changes who it is about. */
function WhoKeeps({ config }: { config: Config | null }) {
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  const split = config?.split ?? SPLITS.plan2026;
  const s = computeSplit(TARIFFS.motorbike, { city: split.city, attendant: split.attendant, supervisor: split.supervisor });
  const lines = [
    { who: L('Pak Darto dapat', 'Pak Darto keeps'), amt: rp(s.attendant), c: 'var(--att)' },
    { who: L('Pemkot dapat', 'The city keeps'), amt: rp(s.fees.city), c: 'var(--city)' },
    { who: L('Korlapnya dapat', 'His supervisor keeps'), amt: rp(s.fees.supervisor), c: 'var(--sup)' },
    { who: L('Hub dapat', 'The hub keeps'), amt: rp(0), c: 'var(--ink-3)' },
  ];
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false);
  useEffect(() => {
    if (hold || reduced()) return;
    const t = setInterval(() => setI((x) => (x + 1) % lines.length), 2400);
    return () => clearInterval(t);
  }, [hold, lines.length]);
  return (
    <section className="ch ch-paper who" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
      <div className="who-grid">
        <p className="who-of">{L('Dari setiap karcis motor Rp2.000,', 'Of every Rp2.000 motorbike ticket,')}</p>
        <ul className="who-list" aria-live="polite">
          {lines.map((l, k) => (
            <li key={l.who} className={k === i ? 'on' : ''}>
              <button onClick={() => setI(k)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
                {l.who} <b style={{ '--role': l.c } as React.CSSProperties}>{l.amt}</b>
              </button>
            </li>
          ))}
        </ul>
        <div className="who-art" aria-hidden="true">
          <Motorbike size={120} color="var(--ink)" />
          <div className="who-strip">
            <div className="who-strip-head">
              <span>KARCIS</span>
              <b>{rp(s.total)}</b>
            </div>
            {lines.slice(0, 3).map((l, k) => (
              <div
                key={l.who}
                className={`who-seg${k === i ? ' on' : ''}`}
                style={{ flexGrow: [s.attendant, s.fees.city, s.fees.supervisor][k], ['--role' as string]: l.c } as React.CSSProperties}
              >
                <span>{(lang === 'id' ? ['Jukir', 'Pemkot', 'Korlap'] : ['Attendant', 'City', 'Supervisor'])[k]}</span>
                <b>{l.amt}</b>
              </div>
            ))}
            <Perf className="who-strip-perf" color="var(--paper)" />
          </div>
        </div>
      </div>
    </section>
  );
}

/** MEASURED: one giant number with a selector; every value from results.json. */
function Measured({ results }: { results: Results | null }) {
  const { lang } = useT();
  const items = useMemo(() => {
    const L = (id: string, en: string) => (lang === 'id' ? id : en);
    if (!results) return [];
    const out: { label: string; big: string; note: string }[] = [];
    const h = results.headline;
    if (h)
      out.push({
        label: L('Dari ketuk ke saldo', 'Tap to balance'),
        big: L(idSecs(`${h.median_s.toFixed(2)} s`), `${h.median_s.toFixed(2)} s`),
        note: L(
          `median dari ${h.n} pembayaran testnet yang disisihkan untuk uji; p95 ${idSecs(`${h.p95_s.toFixed(2)} s`)}`,
          `median of ${h.n} held-out testnet payments; p95 ${h.p95_s.toFixed(2)} s`,
        ),
      });
    const m2 = results.m2;
    if (m2) out.push({ label: L('Pembagian tepat', 'Splits exact'), big: `${m2.exact}/${m2.checked}`, note: L('setiap bagian dicek ke node, sampai ke rupiahnya', 'every share checked against the nodes, to the rupiah') });
    if (m2) out.push({ label: L('Kelebihan tagih', 'Overcharged'), big: String(m2.overcharges), note: L('pembayaran yang mengambil lebih dari tarif', 'payments that took more than the tariff') });
    const g1 = results.m4?.gossip1s;
    const fc = g1?.first_correct_payment?.median_ms ?? g1?.propagation?.median_ms;
    if (fc !== undefined)
      out.push({
        label: L('Perubahan aturan', 'Regulation change'),
        big: L(idSecs(secs(fc)), secs(fc)),
        note: L(
          `median dari saat Pemkot mengubah tarif biayanya sampai pembayaran pertama terbagi dengan cara baru (${g1?.trials} percobaan)`,
          `median from the city changing its fee rate to the first payment split the new way (${g1?.trials} trials)`,
        ),
      });
    const top = results.m7?.by_load?.[results.m7.by_load.length - 1];
    if (top)
      out.push({
        label: L('Serentak', 'At once'),
        big: `${top.succeeded}/${top.payments}`,
        note: L(
          `pembayaran yang dikirim ${top.concurrent} sekaligus berhasil masuk; median ${idSecs(secs(top.median_ms))}`,
          `payments sent ${top.concurrent} at a time went through; median ${secs(top.median_ms)}`,
        ),
      });
    return out;
  }, [results, lang]);
  const [i, setI] = useState(0);
  const cur = items[Math.min(i, items.length - 1)];
  const big = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!big.current || reduced()) return;
    gsap.fromTo(big.current, { yPercent: 30, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.5, ease: 'expo.out' });
  }, [i, cur?.big]);
  const ref = useReveal(items.length);
  return (
    <section className="ch ch-pink" ref={ref as React.RefObject<HTMLElement>}>
      <h2 className="giant" data-rise>
        <Lines>{lang === 'id' ? ['Terukur'] : ['Measured']}</Lines>
      </h2>
      <div className="stats">
        <div className="stat-list" role="tablist" aria-label={lang === 'id' ? 'Hasil terukur' : 'Measured results'}>
          {items.map((it, k) => (
            <div key={it.label}>
              <button role="tab" aria-selected={k === i} className={k === i ? 'on' : ''} onClick={() => setI(k)} onMouseEnter={() => setI(k)}>
                {it.label}
              </button>
            </div>
          ))}
        </div>
        <div className="stat-big" role="tabpanel">
          <div ref={big} className="stat-num">
            {cur?.big ?? '…'}
          </div>
          <p className="stat-note">{cur?.note}</p>
          <Link to="/proof" className="cta-line" viewTransition>
            {lang === 'id' ? 'Semua angka, metodenya, dan satu hasil negatif →' : 'Every number, the method and one negative result →'}
          </Link>{' '}
          <Link to="/check" className="cta-line" viewTransition>
            {lang === 'id' ? 'Atau uji ulang klaim utama secara langsung, sekarang juga →' : 'Or re-test the main claims live, right now →'}
          </Link>
        </div>
      </div>
    </section>
  );
}

/** Latest receipts as small tickets you can drag through. */
function Receipts() {
  const { data } = useLive<{ receipts: Receipt[] }>('/receipts?limit=14', 15_000);
  const list = (data?.receipts ?? []).filter((r) => r.status === 'Success').slice(0, 10);
  const strip = useRef<HTMLDivElement>(null);
  const go = (d: number) => strip.current?.scrollBy({ left: d * 340, behavior: reduced() ? 'auto' : 'smooth' });
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  return (
    <section className="ch ch-paper rec">
      <div className="rec-head">
        <h2 className="h2">{L('Struk terbaru, langsung dari testnet', 'Latest receipts, live from testnet')}</h2>
        <div className="rec-ctl">
          <button onClick={() => go(-1)} aria-label={L('Struk sebelumnya', 'Previous receipts')}>
            ←
          </button>
          <button onClick={() => go(1)} aria-label={L('Struk berikutnya', 'Next receipts')}>
            →
          </button>
          <Link to="/receipts" className="cta-line" viewTransition>
            {L('Semua struk', 'All receipts')}
          </Link>
        </div>
      </div>
      <div className="rec-strip" ref={strip} tabIndex={0} aria-label={L('Struk terbaru', 'Latest receipts')}>
        {list.map((r) => (
          <Link key={r.paymentHash} to={`/receipts/${r.paymentHash}`} className="rec-item" viewTransition>
            <div className="rec-time">{r.paidAt ? `${new Date(r.paidAt).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' })} WIB` : ''}</div>
            <div className="rec-tariff">{rp(r.tariff)}</div>
            <div className="rec-veh">{r.vehicleClass === 'car' ? L('Mobil', 'Car') : L('Motor', 'Motorbike')} · {r.pointId}</div>
            <Perf color="var(--line)" />
            <dl>
              <div>
                <dt>{L('Jukir', 'Attendant')}</dt>
                <dd style={{ color: 'var(--att)' }}>{rp(r.shares.attendant)}</dd>
              </div>
              <div>
                <dt>{L('Pemkot', 'City')}</dt>
                <dd style={{ color: 'var(--city)' }}>{rp(r.shares.city)}</dd>
              </div>
              <div>
                <dt>{L('Korlap', 'Supervisor')}</dt>
                <dd style={{ color: 'var(--sup)' }}>{rp(r.shares.supervisor)}</dd>
              </div>
            </dl>
            <div className="rec-foot">
              {r.scanToPaidMs ? L(`${(r.scanToPaidMs / 1000).toFixed(2).replace('.', ',')} dtk`, `${(r.scanToPaidMs / 1000).toFixed(2)} s`) : ''} {r.exact ? L('· tepat', '· exact') : ''}
            </div>
          </Link>
        ))}
        {!list.length && <p className="muted">{L('Menunggu pembayaran pertama…', 'Waiting for the first payment…')}</p>}
      </div>
    </section>
  );
}

const PRESETS = [
  { key: 'plan2026', label: '2026 regulation', note: 'city 50 · attendant 40 · supervisor 10', labelId: 'Aturan 2026', noteId: 'Pemkot 50 · jukir 40 · korlap 10' },
  { key: 'launch2024', label: 'Jan 2024 launch', note: 'city 60 · attendant 35 · supervisor 5', labelId: 'Peluncuran Jan 2024', noteId: 'Pemkot 60 · jukir 35 · korlap 5' },
  { key: 'y2025', label: '2025 split', note: 'city 70 · attendant 20 · supervisor 10', labelId: 'Pembagian 2025', noteId: 'Pemkot 70 · jukir 20 · korlap 10' },
  { key: 'demoChange', label: 'Attendant first', note: 'city 40 · attendant 50 · supervisor 10', labelId: 'Jukir diutamakan', noteId: 'Pemkot 40 · jukir 50 · korlap 10' },
  { key: 'sidoarjo', label: 'Sidoarjo', note: 'city 60 · attendant 40 · no supervisor', labelId: 'Sidoarjo', noteId: 'Pemkab 60 · jukir 40 · tanpa korlap' },
] as const;

/** REGULATION: turn the dials; the ticket shows the exact split and the fee rates that make it. */
function Regulation() {
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  const loc = lang === 'id' ? 'id-ID' : 'en';
  const [p, setP] = useState(0);
  const [veh, setVeh] = useState<'motorbike' | 'car'>('motorbike');
  const preset = PRESETS[p]!;
  const s = computeSplit(TARIFFS[veh], SPLITS[preset.key]);
  const ref = useReveal();
  return (
    <section className="ch ch-kerb" ref={ref as React.RefObject<HTMLElement>}>
      <h2 className="giant" data-rise>
        <Lines>{lang === 'id' ? ['Aturannya', 'adalah tarif'] : ['The rule', 'is a rate']}</Lines>
      </h2>
      <div className="reg">
        <div className="reg-dials">
          <p className="ch-lead">
            {L(
              'Satu Perwali menjadi satu tarif biaya di satu kanal. Putar pengaturnya dan lihat seperti apa setiap pembagian di karcis.',
              'A city regulation becomes one fee rate on one channel. Turn the dials and see what each split looks like on a ticket.',
            )}
          </p>
          <div className="dial-label">{L('Kendaraan', 'Vehicle')}</div>
          <div className="dial-row" role="radiogroup" aria-label={L('Kendaraan', 'Vehicle')}>
            {(['motorbike', 'car'] as const).map((v) => (
              <button key={v} role="radio" aria-checked={veh === v} className={veh === v ? 'on' : ''} onClick={() => setVeh(v)}>
                {v === 'car' ? L(`Mobil ${rp(TARIFFS.car)}`, `Car ${rp(TARIFFS.car)}`) : L(`Motor ${rp(TARIFFS.motorbike)}`, `Motorbike ${rp(TARIFFS.motorbike)}`)}
              </button>
            ))}
          </div>
          <div className="dial-label">{L('Aturan', 'Regulation')}</div>
          <div className="dial-col" role="radiogroup" aria-label={L('Aturan', 'Regulation')}>
            {PRESETS.map((x, k) => (
              <button key={x.key} role="radio" aria-checked={p === k} className={p === k ? 'on' : ''} onClick={() => setP(k)}>
                <b>{L(x.labelId, x.label)}</b>
                <span>{L(x.noteId, x.note)}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="reg-ticket">
          <div className="reg-sheet">
            <div className="reg-top">
              <span>{L(preset.labelId, preset.label).toUpperCase()}</span>
              <span>{s.exact ? L('TEPAT SAMPAI KE RUPIAH', 'EXACT TO THE RUPIAH') : L('TIDAK TEPAT', 'NOT EXACT')}</span>
            </div>
            <div className="reg-total">{rp(s.tariff)}</div>
            <table className="reg-table" tabIndex={0}>
              <tbody>
                <tr>
                  <th>{lang === 'id' ? 'Tagihan jukir' : <>Attendant&apos;s invoice</>}</th>
                  <td style={{ color: 'var(--att)' }}>{rp(s.attendant)}</td>
                </tr>
                <tr>
                  <th>{lang === 'id' ? <>Bagian Pemkot pada tarif {s.cityRate.toLocaleString(loc)} ppm</> : <>City keeps at {s.cityRate.toLocaleString(loc)} ppm</>}</th>
                  <td style={{ color: 'var(--city)' }}>{rp(s.fees.city)}</td>
                </tr>
                <tr>
                  <th>{lang === 'id' ? <>Bagian korlap pada tarif {s.supervisorRate.toLocaleString(loc)} ppm</> : <>Supervisor keeps at {s.supervisorRate.toLocaleString(loc)} ppm</>}</th>
                  <td style={{ color: 'var(--sup)' }}>{rp(s.fees.supervisor)}</td>
                </tr>
                <tr>
                  <th>{L('Batas biaya (tarif − jukir)', 'Fee cap (tariff − attendant)')}</th>
                  <td>{rp(s.maxFeeAmount)}</td>
                </tr>
              </tbody>
            </table>
            <div className="split-bar" aria-hidden="true">
              <div className="c-att" style={{ flexGrow: s.attendant }} />
              <div className="c-city" style={{ flexGrow: s.fees.city }} />
              <div className="c-sup" style={{ flexGrow: Math.max(s.fees.supervisor, 0.0001) }} />
            </div>
            <p className="reg-note">
              {lang === 'id' ? (
                'Dihitung di browser Anda dengan rumus biaya yang sama dengan yang dipakai node. Untuk mengubahnya sungguhan, buka'
              ) : (
                <>
              Computed in your browser with the same fee maths the nodes use. To change it for real, open the
                </>
              )}{' '}
              <Link to="/city" viewTransition>
                {L('konsol Pemkot', 'city console')}
              </Link>
              .
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function TryIt({ config }: { config: Config | null }) {
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  const split = config?.split ?? SPLITS.plan2026;
  const s = useMemo(() => computeSplit(TARIFFS.motorbike, { city: split.city, attendant: split.attendant, supervisor: split.supervisor }), [split.city, split.attendant, split.supervisor]);
  const phones = [
    { who: L('Pengendara', 'Motorist'), line: L('memindai rompi, ketuk Bayar', 'scans the vest, taps Pay'), amt: '−' + rp(s.total), c: 'var(--paper)' },
    { who: 'Pak Darto', line: L('node-nya menerima pembayaran', 'his node is paid'), amt: '+' + rp(s.attendant), c: 'var(--vest)' },
    { who: L('Korlap', 'Supervisor'), line: L('menyimpan biaya routing', 'keeps the routing fee'), amt: '+' + rp(s.fees.supervisor), c: 'var(--sup-soft)' },
    { who: L('Pemkot', 'City'), line: L('menyimpan biaya routing', 'keeps the routing fee'), amt: '+' + rp(s.fees.city), c: '#7fd4ad' },
  ];
  return (
    <section className="ch ch-green try">
      <div className="try-grid">
        <div>
          <Link to="/stage" className="try-link" viewTransition tabIndex={-1} aria-hidden="true">
            <span className="giant">{L('Coba', 'Try it')}</span>
          </Link>
          <p className="try-sub">
            {L(
              'Empat HP di satu layar, satu pembayaran sungguhan di testnet, sekitar 60 detik. Tanpa instal, tanpa akun.',
              'Four phones on one screen, one real payment on testnet, about 60 seconds. No install, no account.',
            )}
          </p>
          <Link to="/stage" className="cta-paper" viewTransition>
            {L('Buka demo langsung', 'Open the live demo')} <span aria-hidden="true">→</span>
          </Link>
        </div>
        <ol className="try-phones" aria-label={L('Yang tampil di empat HP setelah satu pembayaran', 'What the four phones show after one payment')}>
          {phones.map((p, i) => (
            <li key={p.who} style={{ ['--i' as string]: i, ['--c' as string]: p.c }}>
              <span className="tp-who">{p.who}</span>
              <span className="tp-line">{p.line}</span>
              <b className="tp-amt">{p.amt}</b>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export default function Home() {
  const { data: config } = useLive<Config>('/config', 30_000);
  const results = useResults();
  const { data: count } = useLive<{ count?: number }>('/receipts?limit=1', 20_000);
  return (
    <div className="home">
      <Hero results={results} serial={count?.count ?? 0} />
      <Route config={config} />
      <WhoKeeps config={config} />
      <Measured results={results} />
      <Receipts />
      <Regulation />
      <TryIt config={config} />
    </div>
  );
}
