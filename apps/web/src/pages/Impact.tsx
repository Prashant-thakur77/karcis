import { useState } from 'react';
import { Link } from 'react-router-dom';

/** Measured in this project (measure/results.json): median send-to-Paid, and CKB locked per channel. */
const MEDIAN_S = 0.42;
const CKB_PER_CHANNEL = 362;

const SURABAYA = { attendants: 1749, revenue: 25, share: 40, delay: 24, digital: 100, fee: 0.5 };

const bn = (n: number) => (n >= 1e9 ? `Rp${(n / 1e9).toLocaleString('en', { maximumFractionDigits: 1 })} billion` : n >= 1e6 ? `Rp${(n / 1e6).toLocaleString('en', { maximumFractionDigits: 1 })} million` : `Rp${Math.round(n).toLocaleString('id-ID')}`);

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
        <div className="kicker">Impact calculator</div>
        <h1 className="page-title">What paying the share inside the payment changes</h1>
        <p className="lead-app">
          Move the inputs to fit a city. It starts on Surabaya&apos;s own figures. Every result below is an estimate worked out from these inputs, with the working shown. The only measured values
          are the 0.42 s median payment time and the CKB locked per channel, both from this project&apos;s testnet runs.
        </p>
      </div>

      <div className="imp-grid">
        <section className="card stack" aria-labelledby="in-h">
          <div className="net-bar">
            <h2 className="h-card" id="in-h" style={{ margin: 0 }}>
              The city
            </h2>
            <button className="btn ghost" onClick={() => setV(SURABAYA)}>
              Reset to Surabaya
            </button>
          </div>
          <Field id="att" label="Attendants" hint="Surabaya: 1,749 registered (Suara Surabaya, Dec 2025)." value={v.attendants} min={10} max={5000} step={1} onChange={set('attendants')} />
          <Field id="rev" label="Parking revenue a year" hint="Surabaya: about Rp25 billion for 2025, from a city advertorial." value={v.revenue} min={1} max={100} step={0.5} unit="billion Rp" onChange={set('revenue')} />
          <Field id="share" label="Attendant's share" hint="Surabaya 2026: 40% (city 50%, supervisor 10%)." value={v.share} min={10} max={90} step={1} unit="%" onChange={set('share')} />
          <Field id="delay" label="How long the share waits today" hint={'Surabaya: "at the latest 24 hours (H+1)", agency head, Sep 2026.'} value={v.delay} min={0} max={72} step={1} unit="hours" onChange={set('delay')} />
          <Field id="dig" label="Share of payments made digitally" hint="A what-if. By June 2026, 926 of 1,749 Surabaya attendants were active in the digital system." value={v.digital} min={5} max={100} step={5} unit="%" onChange={set('digital')} />
          <Field id="fee" label="KARCIS fee, from the city's share" hint="The pricing assumption in the submission; untested." value={v.fee} min={0} max={3} step={0.1} unit="%" onChange={set('fee')} />
        </section>

        <section className="card stack" aria-labelledby="out-h" aria-live="polite">
          <h2 className="h-card" id="out-h" style={{ margin: 0 }}>
            For the attendants
          </h2>
          <div className="imp-compare">
            <div>
              <div className="imp-label">Today</div>
              <div className="imp-big bad">{v.delay ? `up to ${v.delay} h` : 'same day'}</div>
              <div className="small">before the share reaches the attendant</div>
            </div>
            <div>
              <div className="imp-label">With KARCIS</div>
              <div className="imp-big ok">{MEDIAN_S} s</div>
              <div className="small">median, measured on testnet</div>
            </div>
          </div>
          <dl className="imp-out">
            <div>
              <dt>Attendants&apos; share paid digitally, a year</dt>
              <dd>{bn(attendantYear)}</dd>
              <dd className="small muted">
                {v.revenue} billion × {v.digital}% digital × {v.share}%
              </dd>
            </div>
            <div>
              <dt>One attendant, an average day</dt>
              <dd>{bn(perAttendantDay)}</dd>
              <dd className="small muted">the year&apos;s share ÷ {v.attendants.toLocaleString('en')} attendants ÷ 365</dd>
            </div>
            <div>
              <dt>Attendants&apos; money held by the city at any moment today</dt>
              <dd>{bn(heldNow)}</dd>
              <dd className="small muted">a day&apos;s share × {v.delay} h ÷ 24 h. With KARCIS the share lands on the attendant's own node inside the payment.</dd>
            </div>
            <div>
              <dt>Hours attendants spend waiting for earned money, a year</dt>
              <dd>{Math.round(waitHoursYear).toLocaleString('en')} h</dd>
              <dd className="small muted">attendants × 365 days × half the delay, the average wait for a payment made during the day</dd>
            </div>
          </dl>

          <h2 className="h-card imp-sub">
            What it costs to run
          </h2>
          <dl className="imp-out">
            <div>
              <dt>Liquidity in the city → attendant channels</dt>
              <dd>{bn(channelFloat)}</dd>
              <dd className="small muted">
                about one day of attendants&apos; takings, pre-funded and moved back each evening by the cash-out loop. Roughly what the city holds today, but held in channels the attendant is paid
                from, not in the city&apos;s account.
              </dd>
            </div>
            <div>
              <dt>CKB locked as channel capacity</dt>
              <dd>{ckb.toLocaleString('en')} CKB</dd>
              <dd className="small muted">one channel per attendant × {CKB_PER_CHANNEL} CKB, the median measured per channel; returned when a channel closes</dd>
            </div>
            <div>
              <dt>KARCIS fee, a year</dt>
              <dd>{bn(fee)}</dd>
              <dd className="small muted">
                {v.fee}% of digital revenue, taken from the city&apos;s share; the attendant&apos;s share and the motorist&apos;s price don&apos;t change
              </dd>
            </div>
          </dl>
        </section>
      </div>

      <p className="small muted">
        Sources for each default are in <a href="https://github.com/Prashant-thakur77/karcis/blob/main/docs/evidence.md">docs/evidence.md</a>. The measured values come from{' '}
        <Link to="/proof">Measured</Link>. tIDR on testnet stands in for rupiah; a pilot needs a licensed rupiah instrument.
      </p>
    </div>
  );
}
