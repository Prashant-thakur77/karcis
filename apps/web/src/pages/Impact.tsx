import { useT } from '../i18n';
import { useState } from 'react';
import { Link } from 'react-router-dom';

/** Measured in this project (measure/results.json): median send-to-Paid, and CKB locked per channel. */
const MEDIAN_S = 0.42;
const CKB_PER_CHANNEL = 362;

const SURABAYA = { attendants: 1749, revenue: 25, share: 40, delay: 24, digital: 100, fee: 0.5 };

const bn = (n: number, id = false) => {
  const f = (x: number) => x.toLocaleString(id ? 'id-ID' : 'en', { maximumFractionDigits: 1 });
  if (n >= 1e9) return `Rp${f(n / 1e9)} ${id ? 'miliar' : 'billion'}`;
  if (n >= 1e6) return `Rp${f(n / 1e6)} ${id ? 'juta' : 'million'}`;
  return `Rp${Math.round(n).toLocaleString('id-ID')}`;
};

function Field(props: { id: string; label: string; hint: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (n: number) => void }) {
  return (
    <div className="imp-field">
      <label htmlFor={props.id}>{props.label}</label>
      <div className="imp-input">
        <input
          id={props.id}
          type="range"
          min={props.min}
          max={props.max}
          step={props.step}
          value={props.value}
          onChange={(e) => props.onChange(Number(e.target.value))}
          aria-describedby={`${props.id}-hint`}
        />
        <span className="imp-num">
        <input
          type="number"
          aria-label={`${props.label}, exact value`}
          min={props.min}
          max={props.max}
          step={props.step}
          value={props.value}
          onChange={(e) => props.onChange(Math.min(props.max, Math.max(props.min, Number(e.target.value) || 0)))}
        />
        {props.unit && <span className="imp-unit">{props.unit}</span>}
        </span>
      </div>
      <div className="small muted" id={`${props.id}-hint`}>
        {props.hint}
      </div>
    </div>
  );
}

/** What changes for a city's attendants when their share is paid inside the payment. Every output is an estimate from the inputs. */
export default function ImpactPage() {
  const [v, setV] = useState(SURABAYA);
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  const set = (k: keyof typeof SURABAYA) => (n: number) => setV((x) => ({ ...x, [k]: n }));

  const digitalRevenue = v.revenue * 1e9 * (v.digital / 100);
  const attendantYear = digitalRevenue * (v.share / 100);
  const perAttendantDay = v.attendants ? attendantYear / v.attendants / 365 : 0;
  const heldNow = (attendantYear / 365) * (v.delay / 24);
  const waitHoursYear = v.attendants * 365 * (v.delay / 2);
  const channelFloat = perAttendantDay * v.attendants;
  const ckb = v.attendants * CKB_PER_CHANNEL;
  const fee = digitalRevenue * (v.fee / 100);

  return (
    <div className="stack imp">
      <div>
        <div className="kicker">{L('Kalkulator dampak', 'Impact calculator')}</div>
        <h1 className="page-title">{L('Apa yang berubah jika bagian dibayar di dalam pembayaran', 'What paying the share inside the payment changes')}</h1>
        <p className="lead-app">
          {L(
            'Geser masukan agar sesuai dengan sebuah kota. Awalnya memakai angka Surabaya sendiri. Setiap hasil di bawah adalah perkiraan dari masukan ini, dengan cara hitungnya. Satu-satunya nilai terukur adalah median waktu pembayaran 0,42 detik dan CKB yang terkunci per kanal, keduanya dari uji testnet proyek ini.',
            "Move the inputs to fit a city. It starts on Surabaya's own figures. Every result below is an estimate worked out from these inputs, with the working shown. The only measured values are the 0.42 s median payment time and the CKB locked per channel, both from this project's testnet runs.",
          )}
        </p>
      </div>

      <div className="imp-grid">
        <section className="card stack" aria-labelledby="in-h">
          <div className="net-bar">
            <h2 className="h-card" id="in-h" style={{ margin: 0 }}>
              {L('Kota', 'The city')}
            </h2>
            <button className="btn ghost" onClick={() => setV(SURABAYA)}>
              {L('Kembali ke Surabaya', 'Reset to Surabaya')}
            </button>
          </div>
          <Field id="att" label={L('Jukir', 'Attendants')} hint={L('Surabaya: 1.749 terdaftar (Suara Surabaya, Des 2025).', 'Surabaya: 1,749 registered (Suara Surabaya, Dec 2025).')} value={v.attendants} min={10} max={5000} step={1} onChange={set('attendants')} />
          <Field id="rev" label={L('Pendapatan parkir setahun', 'Parking revenue a year')} hint={L('Surabaya: sekitar Rp25 miliar untuk 2025, dari advertorial Pemkot.', 'Surabaya: about Rp25 billion for 2025, from a city advertorial.')} value={v.revenue} min={1} max={100} step={0.5} unit={L('miliar Rp', 'billion Rp')} onChange={set('revenue')} />
          <Field id="share" label={L('Bagian jukir', "Attendant's share")} hint={L('Surabaya 2026: 40% (Pemkot 50%, korlap 10%).', 'Surabaya 2026: 40% (city 50%, supervisor 10%).')} value={v.share} min={10} max={90} step={1} unit="%" onChange={set('share')} />
          <Field id="delay" label={L('Berapa lama bagian menunggu saat ini', 'How long the share waits today')} hint={L('Surabaya: "paling lambat 24 jam (H+1)", kepala dinas, Sep 2026.', 'Surabaya: "at the latest 24 hours (H+1)", agency head, Sep 2026.')} value={v.delay} min={0} max={72} step={1} unit={L('jam', 'hours')} onChange={set('delay')} />
          <Field id="dig" label={L('Porsi pembayaran digital', 'Share of payments made digitally')} hint={L('Sebuah andai-andai. Per Juni 2026, 926 dari 1.749 jukir Surabaya aktif di sistem digital.', 'A what-if. By June 2026, 926 of 1,749 Surabaya attendants were active in the digital system.')} value={v.digital} min={5} max={100} step={5} unit="%" onChange={set('digital')} />
          <Field id="fee" label={L('Biaya KARCIS, dari bagian Pemkot', "KARCIS fee, from the city's share")} hint={L('Asumsi harga dalam pengajuan; belum diuji.', 'The pricing assumption in the submission; untested.')} value={v.fee} min={0} max={3} step={0.1} unit="%" onChange={set('fee')} />
        </section>

        <section className="card stack" aria-labelledby="out-h" aria-live="polite">
          <h2 className="h-card" id="out-h" style={{ margin: 0 }}>
            {L('Bagi jukir', 'For the attendants')}
          </h2>
          <div className="imp-compare">
            <div>
              <div className="imp-label">{L('Saat ini', 'Today')}</div>
              <div className="imp-big bad">{v.delay ? L(`sampai ${v.delay} jam`, `up to ${v.delay} h`) : L('hari yang sama', 'same day')}</div>
              <div className="small">{L('sebelum bagian sampai ke jukir', 'before the share reaches the attendant')}</div>
            </div>
            <div>
              <div className="imp-label">{L('Dengan KARCIS', 'With KARCIS')}</div>
              <div className="imp-big ok">{lang === 'id' ? `${String(MEDIAN_S).replace('.', ',')} dtk` : `${MEDIAN_S} s`}</div>
              <div className="small">{L('median, terukur di testnet', 'median, measured on testnet')}</div>
            </div>
          </div>
          <dl className="imp-out">
            <div>
              <dt>{L('Bagian jukir yang dibayar digital, setahun', "Attendants' share paid digitally, a year")}</dt>
              <dd>{bn(attendantYear, lang === 'id')}</dd>
              <dd className="small muted">
                {v.revenue} {L('miliar', 'billion')} × {v.digital}% digital × {v.share}%
              </dd>
            </div>
            <div>
              <dt>{L('Satu jukir, hari rata-rata', 'One attendant, an average day')}</dt>
              <dd>{bn(perAttendantDay, lang === 'id')}</dd>
              <dd className="small muted">
                {L('bagian setahun', "the year's share")} ÷ {v.attendants.toLocaleString(lang === 'id' ? 'id-ID' : 'en')} {L('jukir', 'attendants')} ÷ 365
              </dd>
            </div>
            <div>
              <dt>{L('Uang jukir yang dipegang Pemkot pada satu waktu saat ini', "Attendants' money held by the city at any moment today")}</dt>
              <dd>{bn(heldNow, lang === 'id')}</dd>
              <dd className="small muted">
                {L(
                  `bagian sehari × ${v.delay} jam ÷ 24 jam. Dengan KARCIS bagian itu sampai di node jukir sendiri di dalam pembayaran.`,
                  `a day's share × ${v.delay} h ÷ 24 h. With KARCIS the share lands on the attendant's own node inside the payment.`,
                )}
              </dd>
            </div>
            <div>
              <dt>{L('Jam jukir menunggu uang yang sudah diperoleh, setahun', 'Hours attendants spend waiting for earned money, a year')}</dt>
              <dd>
                {Math.round(waitHoursYear).toLocaleString(lang === 'id' ? 'id-ID' : 'en')} {L('jam', 'h')}
              </dd>
              <dd className="small muted">
                {L('jukir × 365 hari × setengah jeda, rata-rata menunggu untuk pembayaran di siang hari', 'attendants × 365 days × half the delay, the average wait for a payment made during the day')}
              </dd>
            </div>
          </dl>

          <h2 className="h-card imp-sub">
            {L('Biaya menjalankannya', 'What it costs to run')}
          </h2>
          <dl className="imp-out">
            <div>
              <dt>{L('Likuiditas di kanal Pemkot → jukir', 'Liquidity in the city → attendant channels')}</dt>
              <dd>{bn(channelFloat, lang === 'id')}</dd>
              <dd className="small muted">
                {L(
                  'sekitar satu hari pendapatan jukir, didanai di muka dan dikembalikan setiap sore lewat penarikan. Kira-kira sebesar yang dipegang Pemkot saat ini, tetapi berada di kanal tempat jukir dibayar, bukan di rekening Pemkot.',
                  "about one day of attendants' takings, pre-funded and moved back each evening by the cash-out loop. Roughly what the city holds today, but held in channels the attendant is paid from, not in the city's account.",
                )}
              </dd>
            </div>
            <div>
              <dt>{L('CKB terkunci sebagai kapasitas kanal', 'CKB locked as channel capacity')}</dt>
              <dd>{ckb.toLocaleString(lang === 'id' ? 'id-ID' : 'en')} CKB</dd>
              <dd className="small muted">
                {L(
                  `satu kanal per jukir × ${CKB_PER_CHANNEL} CKB, median terukur per kanal; kembali saat kanal ditutup`,
                  `one channel per attendant × ${CKB_PER_CHANNEL} CKB, the median measured per channel; returned when a channel closes`,
                )}
              </dd>
            </div>
            <div>
              <dt>{L('Biaya KARCIS, setahun', 'KARCIS fee, a year')}</dt>
              <dd>{bn(fee, lang === 'id')}</dd>
              <dd className="small muted">
                {L(
                  `${v.fee}% dari pendapatan digital, diambil dari bagian Pemkot; bagian jukir dan harga bagi pengendara tidak berubah`,
                  `${v.fee}% of digital revenue, taken from the city's share; the attendant's share and the motorist's price don't change`,
                )}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      <p className="small muted">
        {L('Sumber setiap angka awal ada di', 'Sources for each default are in')}{' '}
        <a href="https://github.com/Prashant-thakur77/karcis/blob/main/docs/evidence.md">docs/evidence.md</a>. {L('Nilai terukur berasal dari', 'The measured values come from')}{' '}
        <Link to="/proof">{L('Terukur', 'Measured')}</Link>.{' '}
        {L('tIDR di testnet menggantikan rupiah; pilot memerlukan instrumen rupiah berizin.', 'tIDR on testnet stands in for rupiah; a pilot needs a licensed rupiah instrument.')}
      </p>
    </div>
  );
}
