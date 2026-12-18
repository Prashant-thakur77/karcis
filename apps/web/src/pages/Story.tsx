import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLive, type Config } from '../api';
import { Perf, Semanggi, Stamp } from '../art';
import { Lines, useReveal } from '../shell';
import { secs, useResults, type Run } from '../results';

/** Page opening shared by the story pages: one ink, giant title, one plain sentence. */
export function StoryHead({ ink, title, lead, eyebrow }: { ink: 'vest' | 'ink' | 'pink' | 'kerb' | 'green' | 'paper'; title: string[]; lead: ReactNode; eyebrow: string }) {
  const ref = useReveal();
  return (
    <section className={`story-head ch-${ink}`} ref={ref as React.RefObject<HTMLElement>}>
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="giant" data-rise>
        <Lines>{title}</Lines>
      </h1>
      <p className="story-lead" data-rise>
        {lead}
      </p>
    </section>
  );
}

function Bars({ rows, unit = 'ms', max }: { rows: { label: string; value: number; color: string; note?: string }[]; unit?: 'ms' | 'n'; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="bars" role="table">
      {rows.map((r) => (
        <div className="bar-row" role="row" key={r.label}>
          <span className="bar-label" role="cell">
            {r.label}
          </span>
          <span className="bar-track" role="cell" aria-hidden="true">
            <span className="bar-fill" style={{ width: `${Math.max(0.6, (r.value / top) * 100)}%`, background: r.color }} />
          </span>
          <span className="bar-val" role="cell">
            {unit === 'ms' ? secs(r.value) : r.value.toLocaleString('en')}
            {r.note ? <small> {r.note}</small> : null}
          </span>
        </div>
      ))}
    </div>
  );
}

function Block({ id, no, title, children }: { id: string; no: string; title: string; children: ReactNode }) {
  return (
    <section className="proof-block" id={id}>
      <div className="proof-no">{no}</div>
      <div>
        <h2 className="h2">{title}</h2>
        {children}
      </div>
    </section>
  );
}

function RunTable({ runs }: { runs: Run[] }) {
  return (
    <div className="scroll-x">
      <table tabIndex={0}>
        <thead>
          <tr>
            <th>Campaign</th>
            <th className="num">Payments</th>
            <th className="num">Succeeded</th>
            <th className="num">Median</th>
            <th className="num">p95</th>
            <th className="num">p99</th>
            <th className="num">Max</th>
            <th className="num">Exact</th>
            <th className="num">Overcharged</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.label}>
              <td>{r.label}</td>
              <td className="num">{r.n}</td>
              <td className="num">{r.succeeded}</td>
              <td className="num">{secs(r.median_ms)}</td>
              <td className="num">{secs(r.p95_ms)}</td>
              <td className="num">{secs(r.p99_ms)}</td>
              <td className="num">{secs(r.max_ms)}</td>
              <td className="num">
                {r.exact}/{r.checked}
              </td>
              <td className="num">{r.overcharges}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ProofPage() {
  const r = useResults();
  const runs = [...(r?.m1?.tuning ? [r.m1.tuning] : []), ...(r?.m1?.runs ?? [])];
  const g1 = r?.m4?.gossip1s;
  const g20 = r?.m4?.gossip20s;
  const s1 = r?.m5?.gossip1s;
  const load = r?.m7?.by_load ?? [];
  const negs = r?.negatives?.length ? r.negatives : r?.negative ? [r.negative] : [];
  return (
    <div className="story">
      <StoryHead
        ink="pink"
        eyebrow="Measured on CKB testnet"
        title={['Measured']}
        lead={
          <>
            Every number on this site is read from <code>measure/results.json</code>, written by the measurement scripts from raw runs. Tuning runs are shown but the headline is a held-out
            campaign run after the code was frozen.
          </>
        }
      />
      {!r ? (
        <div className="proof proof-wait">
          <p className="muted">Loading results.json…</p>
        </div>
      ) : (
      <div className="proof">
        {r?.conditions && (
          <p className="proof-cond">
            Conditions: fnn {r.conditions.fnn} · {r.conditions.network} · {r.conditions.topology} · {r.conditions.machine} · gossip {r.conditions.gossipIntervalMs} ms
            {r.generatedAt ? ` · results written ${new Date(r.generatedAt).toUTCString()}` : ''}
          </p>
        )}
        <Block id="m1" no="M1" title="Tap to the attendant's balance">
          {r?.headline && (
            <p className="proof-big">
              <b>{r.headline.median_s.toFixed(2)} s</b> median over {r.headline.n} held-out payments (p95 {r.headline.p95_s.toFixed(2)} s). Today: {r.m1?.baseline ?? 'up to 24 hours'}.
            </p>
          )}
          <RunTable runs={runs} />
          <p className="small muted">Timed from the scan response to the attendant node reporting the invoice paid; polled every 100 ms, so values carry up to 0.1 s of polling.</p>
        </Block>
        <Block id="m2" no="M2" title="Exact to the rupiah, never above the tariff">
          {r?.m2 && (
            <p className="proof-big">
              <b>
                {r.m2.exact}/{r.m2.checked}
              </b>{' '}
              splits matched the regulation on every node · <b>{r.m2.overcharges}</b> overcharges
            </p>
          )}
        </Block>
        {r?.m3 && (
          <Block id="m3" no="M3" title="Nobody holds the attendant's money">
            <p className="proof-big">
              <b>{Math.round(r.m3.rate * 100)}%</b> of {r.m3.n} payments
            </p>
            <p className="small">
              {r.m3.definition}. Baseline: {r.m3.baseline}
            </p>
          </Block>
        )}
        {g1 && (
        <Block id="m4" no="M4" title="A regulation change reaches the next payment">
          <Bars
            rows={[
              ...(g1 ? [{ label: 'Gossip 1 s (KARCIS): payer sees new fee', value: g1.propagation.median_ms, color: 'var(--att-fill)' }] : []),
              ...(g1?.first_correct_payment ? [{ label: 'Gossip 1 s: first payment split the new way', value: g1.first_correct_payment.median_ms, color: 'var(--city-fill)' }] : []),
              ...(g20 ? [{ label: 'Gossip 20 s (fnn default): payer sees new fee', value: g20.propagation.median_ms, color: 'var(--ink-3)' }] : []),
              ...(g20?.first_correct_payment ? [{ label: 'Gossip 20 s: first payment split the new way', value: g20.first_correct_payment.median_ms, color: 'var(--ink-2)' }] : []),
            ]}
          />
          <p className="small muted">
            Medians over {g1?.trials ?? '–'} trials at 1 s and {g20?.trials ?? '–'} at 20 s, alternating 50/40/10 and 40/50/10 on the three city channels. The wallet pays once its own graph shows
            the new fee.
          </p>
        </Block>
        )}
        {s1 && (
        <Block id="m5" no="M5" title="A stale fee is refused, not overcharged">
          {s1 && (
            <p className="proof-big">
              Fee drops paid with the old fee: <b>{s1.drop.refused_nothing_charged}</b> of {s1.drop.trials} refused, nothing charged · overcharges <b>{s1.drop.overcharges}</b>
            </p>
          )}
          <p className="small">
            The fee cap is tariff minus the attendant&apos;s share, so a route whose fees no longer fit is refused by the payer&apos;s own node before anything moves. Fee rises are covered
            by the negative result below.
          </p>
        </Block>
        )}
        {r?.m6 && (
          <Block id="m6" no="M6" title="Quota mode: the city's deposit first">
            <Bars
              unit="n"
              rows={(r.m6.simulated ?? []).map((q) => ({ label: `Deposit Rp${q.deposit.toLocaleString('id-ID')}`, value: q.depositCoveredAtVehicle, color: 'var(--city-fill)', note: `vehicles of ${q.vehicles}` }))}
            />
            <p className="small muted">Simulated day of {r.m6.simulated?.[0]?.vehicles ?? '–'} vehicles; every payment exact. The live run switched one attendant channel to fee 0 once the deposit was met.</p>
          </Block>
        )}
        {load.length > 0 && (
          <Block id="m7" no="M7" title="Many motorists at once">
            <Bars rows={load.map((b) => ({ label: `${b.concurrent} at once: ${b.succeeded}/${b.payments} paid`, value: b.median_ms, color: 'var(--sup-fill)', note: `p95 ${secs(b.p95_ms)}` }))} />
          </Block>
        )}
        {r?.m8?.length ? (
          <Block id="m8" no="M8" title="Soak">
            {r.m8.map((s) => (
              <p key={s.label} className="small">
                {s.label}: {s.payments} payments over {s.planned_minutes} min{s.complete ? '' : ' (stopped early)'}, {s.succeeded} succeeded, median {secs(s.median_ms)}, p95 {secs(s.p95_ms)}.
              </p>
            ))}
          </Block>
        ) : null}
        {r?.m10 && (
          <Block id="m10" no="M10" title="What the channels cost on chain">
            <p className="proof-big">
              <b>{r.m10.open_channels}</b> channels · <b>{r.m10.funding_fees_ckb_total} CKB</b> in funding fees in total · {r.m10.locked_ckb_total.toLocaleString('en')} CKB locked as
              capacity (returned on close)
            </p>
            <p className="small muted">
              At {r.m10.ckb_usd} USD per CKB ({r.m10.ckb_usd_source}), the funding fees came to {r.m10.funding_fees_usd_total > 0 ? `about $${r.m10.funding_fees_usd_total}` : 'less than a millionth of a US dollar'}. Payments themselves cost nothing on chain.
            </p>
          </Block>
        )}
        <section className="proof-neg">
          <Stamp color="var(--red)" rotate={-4}>
            Negative results
          </Stamp>
          {negs.map((n) => (
            <div key={n.metric} className="neg">
              <h3>{n.metric}</h3>
              <p>{n.finding}</p>
              <p className="small">
                <b>Cause:</b> {n.cause}
              </p>
              <p className="small">
                <b>What KARCIS does:</b> {n.mitigation}
              </p>
            </div>
          ))}
          {!negs.length && <p className="muted">{r ? 'Not in results.json yet.' : 'Loading…'}</p>}
        </section>
      </div>
      )}
    </div>
  );
}

export function AboutPage() {
  const { data: config } = useLive<Config>('/config', 60_000);
  return (
    <div className="story">
      <StoryHead
        ink="vest"
        eyebrow="Why Surabaya"
        title={['Pay the', 'jukir first']}
        lead="Surabaya has about 1,749 street-parking attendants. Since the city went digital, their share reaches them after the city has collected it. KARCIS pays the attendant inside the same payment."
      />
      <div className="about">
        <section className="about-row">
          <h2 className="h2">What happened</h2>
          <ol className="timeline">
            <li>
              <b>Jan 2024</b> QR parking launches with 60% for the city, 35% for the attendant, 5% for the supervisor. Attendants say 35% is too little.
            </li>
            <li>
              <b>2025</b> The split is 70/20/10. The 2026 regulation sets 50/40/10: the attendant&apos;s 40%.
            </li>
            <li>
              <b>Apr–Jun 2026</b> 711, then 926, of 1,749 attendants active in the digital system.
            </li>
            <li>
              <b>31 Aug 2026</b> Attendants protest for same-day pay. The agency head answers that shares arrive at the latest 24 hours after collection.
            </li>
          </ol>
          <p className="small muted">Sources are listed with links in docs/evidence.md in the repository.</p>
        </section>
        <Perf color="var(--line)" />
        <section className="about-row">
          <h2 className="h2">What KARCIS changes</h2>
          <div className="about-cols">
            <div>
              <Semanggi size={44} color="var(--att-fill)" />
              <h3>The attendant holds his share</h3>
              <p>On his own node, in the same payment as the motorist&apos;s tap. Nobody holds it for him, and he can cash out at fee 0.</p>
            </div>
            <div>
              <Semanggi size={44} color="var(--city-fill)" />
              <h3>The city sets the rule as a rate</h3>
              <p>A new regulation is one fee rate on the city&apos;s channels, with an effective time. The city keeps its share as it forwards.</p>
            </div>
            <div>
              <Semanggi size={44} color="var(--sup-fill)" />
              <h3>The supervisor is paid per car</h3>
              <p>His node forwards and keeps its fee: no envelope at the end of the day.</p>
            </div>
          </div>
        </section>
        <Perf color="var(--line)" />
        <section className="about-row">
          <h2 className="h2">Live and mocked</h2>
          <div className="about-cols two">
            <div>
              <Stamp color="var(--city)" rotate={-3}>
                Live on testnet
              </Stamp>
              <ul>{config?.liveVsMocked.live.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
            <div>
              <Stamp color="var(--red)" rotate={3}>
                Mocked
              </Stamp>
              <ul>{config?.liveVsMocked.mocked.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          </div>
        </section>
        <Perf color="var(--line)" />
        <section className="about-row">
          <h2 className="h2">What comes next</h2>
          <p>
            Attendants holding their own keys on their phones; a licensed rupiah asset in place of tIDR; one pilot street with the city agency and its bank. The code, the measurements
            and the runbook are in the repository.
          </p>
          <Link className="cta-ink" to="/stage" viewTransition>
            Try the live demo →
          </Link>
        </section>
      </div>
    </div>
  );
}

export function NotFound() {
  return (
    <div className="story">
      <section className="story-head ch-kerb nf">
        <p className="eyebrow">404</p>
        <h1 className="giant">No parking here</h1>
        <p className="story-lead">This page has no attendant. The ticket you are looking for may have been torn off already.</p>
        <Stamp color="var(--red)" rotate={-8}>
          DILARANG PARKIR
        </Stamp>
        <p>
          <Link className="cta-ink" to="/" viewTransition>
            Back to the start →
          </Link>
        </p>
      </section>
    </div>
  );
}
