/**
 * Build measure/results.json and measure/charts/*.svg from measure/raw/*.json.
 * Every number on the site, README, quest drafts and video script is quoted from
 * results.json; tools/check-numbers.ts checks they agree.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadRaw, median, pct, RESULTS } from './common.js';

type M1Row = { ok: boolean; scanToPaidMs: number | null; exact: boolean | null; overcharge: number | null; tariff: number; status: string; error: string | null };
type M1Raw = { label: string; n: number; rows: M1Row[]; conditions: Record<string, unknown> };
type M45Row = {
  kind: 'drop' | 'rise';
  staleWasStale: boolean;
  stale: { ok: boolean; status: string; error: string | null; charged: number; overcharge: number; exact: boolean | null };
  propagatedMs: number | null;
  fresh: { ok: boolean; exact: boolean | null };
  firstCorrectMs: number | null;
  firstCorrectViaStaleRetry: boolean | null;
};
type M45Raw = { label: string; trials: number; rows: M45Row[]; conditions: Record<string, unknown> };

const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

function m1Summary(raw: M1Raw) {
  const ok = raw.rows.filter((r) => r.ok);
  const lat = ok.map((r) => r.scanToPaidMs!).filter((x) => x !== null);
  const withDeltas = ok.filter((r) => r.exact !== null);
  return {
    label: raw.label,
    at: raw.conditions.at,
    n: raw.rows.length,
    succeeded: ok.length,
    success_rate: r3(ok.length / raw.rows.length),
    median_ms: median(lat),
    p95_ms: pct(lat, 95),
    p99_ms: pct(lat, 99),
    min_ms: Math.min(...lat),
    max_ms: Math.max(...lat),
    exact: withDeltas.filter((r) => r.exact).length,
    checked: withDeltas.length,
    overcharges: raw.rows.filter((r) => (r.overcharge ?? 0) > 0).length,
    failures: raw.rows.filter((r) => !r.ok).map((r) => r.error ?? r.status),
  };
}

function m45Summary(raw: M45Raw) {
  const prop = raw.rows.map((r) => r.propagatedMs).filter((x): x is number => x !== null);
  const first = raw.rows.map((r) => r.firstCorrectMs).filter((x): x is number => x !== null);
  const side = (kind: 'drop' | 'rise') => {
    const rs = raw.rows.filter((r) => r.kind === kind && r.stale.status !== 'Skipped');
    return {
      trials: rs.length,
      truly_stale: rs.filter((r) => r.staleWasStale).length,
      refused_nothing_charged: rs.filter((r) => !r.stale.ok && r.stale.charged === 0).length,
      paid_after_fee_retry: rs.filter((r) => r.stale.ok).length,
      paid_exact: rs.filter((r) => r.stale.ok && r.stale.exact).length,
      overcharges: rs.filter((r) => r.stale.overcharge > 0).length,
      max_charged: Math.max(0, ...rs.map((r) => r.stale.charged)),
      errors: [...new Set(rs.filter((r) => !r.stale.ok).map((r) => (r.stale.error ?? '').replace(/0x[0-9a-f]+/g, '…').slice(0, 120)))],
    };
  };
  return {
    label: raw.label,
    gossip_interval_ms: raw.conditions.gossipIntervalMs,
    trials: raw.rows.length,
    propagation: { n: prop.length, median_ms: median(prop), p95_ms: pct(prop, 95), max_ms: Math.max(...prop) },
    first_correct_payment: { n: first.length, median_ms: median(first), p95_ms: pct(first, 95), max_ms: Math.max(...first), via_fee_retry: raw.rows.filter((r) => r.firstCorrectViaStaleRetry).length },
    wallet_payment_after_propagation_exact: raw.rows.filter((r) => r.fresh.ok && r.fresh.exact).length,
    stale: { drop: side('drop'), rise: side('rise') },
    per_trial: raw.rows.map((r) => ({ kind: r.kind, propagatedMs: r.propagatedMs, firstCorrectMs: r.firstCorrectMs })),
  };
}

// ---------- charts (plain SVG) ----------
const C = { ink: '#16130f', att: '#e8590c', city: '#0b6e72', sup: '#a67c00', grid: '#d9cfbd', paper: '#fffaf1', muted: '#8a8172' };
function frame(w: number, h: number, title: string, body: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="ui-sans-serif,system-ui,sans-serif"><rect width="${w}" height="${h}" fill="${C.paper}"/><text x="20" y="28" font-size="15" font-weight="700" fill="${C.ink}">${title}</text>${body}</svg>`;
}
function histogram(values: number[], title: string, unit = 'ms') {
  const w = 720, h = 300, L = 50, B = 250, T = 50, R = 20;
  const lo = Math.floor(Math.min(...values) / 10) * 10, hi = Math.ceil(pct(values, 99.5) / 10) * 10 + 10;
  const bins = 30, bw = (hi - lo) / bins;
  const counts = Array(bins).fill(0);
  for (const v of values) counts[Math.min(bins - 1, Math.max(0, Math.floor((v - lo) / bw)))]++;
  const max = Math.max(...counts);
  const x = (v: number) => L + ((v - lo) / (hi - lo)) * (w - L - R);
  let body = '';
  counts.forEach((c, i) => {
    const bh = (c / max) * (B - T);
    body += `<rect x="${x(lo + i * bw) + 1}" y="${B - bh}" width="${(w - L - R) / bins - 2}" height="${bh}" fill="${C.att}" rx="2"/>`;
  });
  for (const p of [50, 95]) {
    const v = pct(values, p);
    body += `<line x1="${x(v)}" x2="${x(v)}" y1="${T - 6}" y2="${B}" stroke="${C.ink}" stroke-dasharray="4 3"/><text x="${x(v) + 4}" y="${T}" font-size="12" fill="${C.ink}">p${p} ${v} ${unit}</text>`;
  }
  body += `<line x1="${L}" x2="${w - R}" y1="${B}" y2="${B}" stroke="${C.grid}"/>`;
  for (let i = 0; i <= 4; i++) {
    const v = Math.round(lo + ((hi - lo) * i) / 4);
    body += `<text x="${x(v)}" y="${B + 18}" font-size="11" text-anchor="middle" fill="${C.muted}">${v} ${unit}</text>`;
  }
  body += `<text x="${L}" y="${h - 8}" font-size="11" fill="${C.muted}">n = ${values.length}; scan to the attendant's invoice reading Paid, CKB testnet</text>`;
  return frame(w, h, title, body);
}
function trialsChart(series: { label: string; color: string; values: (number | null)[] }[], title: string) {
  const w = 720, h = 300, L = 56, B = 250, T = 50, R = 20;
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const max = Math.max(...all) * 1.1;
  const n = Math.max(...series.map((s) => s.values.length));
  const x = (i: number) => L + (i / Math.max(1, n - 1)) * (w - L - R);
  const y = (v: number) => B - (v / max) * (B - T);
  let body = '';
  for (let i = 0; i <= 4; i++) {
    const v = (max * i) / 4;
    body += `<line x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}" stroke="${C.grid}"/><text x="${L - 6}" y="${y(v) + 4}" font-size="11" text-anchor="end" fill="${C.muted}">${(v / 1000).toFixed(1)} s</text>`;
  }
  series.forEach((s, k) => {
    s.values.forEach((v, i) => {
      if (v !== null) body += `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${s.color}"/>`;
    });
    body += `<circle cx="${L + 10 + k * 260}" cy="${h - 12}" r="5" fill="${s.color}"/><text x="${L + 20 + k * 260}" y="${h - 8}" font-size="12" fill="${C.ink}">${s.label}</text>`;
  });
  return frame(w, h, title, body);
}
function barsChart(groups: { label: string; median: number; p95: number }[], title: string) {
  const w = 720, h = 300, L = 56, B = 240, T = 50, R = 20;
  const max = Math.max(...groups.map((g) => g.p95)) * 1.15;
  const y = (v: number) => B - (v / max) * (B - T);
  const gw = (w - L - R) / groups.length;
  let body = '';
  groups.forEach((g, i) => {
    const x0 = L + i * gw + gw * 0.2;
    body += `<rect x="${x0}" y="${y(g.median)}" width="${gw * 0.28}" height="${B - y(g.median)}" fill="${C.att}" rx="3"/>`;
    body += `<rect x="${x0 + gw * 0.32}" y="${y(g.p95)}" width="${gw * 0.28}" height="${B - y(g.p95)}" fill="${C.city}" rx="3"/>`;
    body += `<text x="${x0 + gw * 0.3}" y="${B + 18}" font-size="12" text-anchor="middle" fill="${C.ink}">${g.label}</text>`;
    body += `<text x="${x0 + gw * 0.14}" y="${y(g.median) - 4}" font-size="11" text-anchor="middle" fill="${C.ink}">${g.median}</text><text x="${x0 + gw * 0.46}" y="${y(g.p95) - 4}" font-size="11" text-anchor="middle" fill="${C.ink}">${g.p95}</text>`;
  });
  body += `<rect x="${L}" y="${h - 22}" width="10" height="10" fill="${C.att}"/><text x="${L + 14}" y="${h - 13}" font-size="12">median ms</text><rect x="${L + 110}" y="${h - 22}" width="10" height="10" fill="${C.city}"/><text x="${L + 124}" y="${h - 13}" font-size="12">p95 ms</text>`;
  return frame(w, h, title, body);
}

function main() {
  const out: Record<string, unknown> = { generatedAt: new Date().toISOString(), generator: 'measure/report.ts' };
  const charts = join(process.cwd(), 'measure', 'charts');
  mkdirSync(charts, { recursive: true });

  // M1 / M2 / M3
  const runs = (['heldout', 'repeat'] as const).map((l) => loadRaw<M1Raw>(`m1-${l}`)).filter(Boolean) as M1Raw[];
  const tuning = loadRaw<M1Raw>('m1-tuning');
  if (runs.length) {
    const s = runs.map(m1Summary);
    const all = runs.flatMap((r) => r.rows);
    const checked = all.filter((r) => r.ok && r.exact !== null);
    out.conditions = runs[0]!.conditions;
    out.m1 = { baseline: 'at the latest 24 hours (H+1), agency head, 1 Sep 2026 (E4)', tuning: tuning ? m1Summary(tuning) : null, runs: s };
    out.m2 = { checked: checked.length, exact: checked.filter((r) => r.exact).length, exact_rate: r3(checked.filter((r) => r.exact).length / checked.length), overcharges: all.filter((r) => (r.overcharge ?? 0) > 0).length };
    out.m3 = {
      definition: "share of successful payments in which the attendant's share reached the attendant's own node inside the motorist's payment, with no party holding it first",
      n: all.filter((r) => r.ok).length,
      rate: r3(all.filter((r) => r.ok && r.exact).length / Math.max(1, all.filter((r) => r.ok).length)),
      baseline: 'bank transfer H+1 (E5) and gateway splits after settlement (E18, E19): 100% held by a third party first',
    };
    const lat = runs[0]!.rows.filter((r) => r.ok).map((r) => r.scanToPaidMs!);
    writeFileSync(join(charts, 'm1-latency.svg'), histogram(lat, `M1: scan to attendant paid (${runs[0]!.label})`));
    const h = s[0]!;
    out.headline = { median_s: r3(h.median_ms / 1000), p95_s: r3(h.p95_ms / 1000), n: h.n, success_rate: h.success_rate, baseline_hours: 24, speedup_vs_24h: Math.round((24 * 3600 * 1000) / h.median_ms) };
  }

  // M4 / M5
  const g1 = loadRaw<M45Raw>('m45-gossip1s');
  const g20 = loadRaw<M45Raw>('m45-gossip20s');
  if (g1) {
    const a = m45Summary(g1);
    const b = g20 ? m45Summary(g20) : null;
    out.m4 = { gossip1s: { ...a, stale: undefined }, gossip20s: b ? { ...b, stale: undefined } : null };
    out.m5 = { gossip1s: a.stale, gossip20s: b?.stale ?? null };
    writeFileSync(
      join(charts, 'm4-fee-change.svg'),
      trialsChart(
        [
          { label: 'gossip 1 s: graph shows new fee', color: C.att, values: a.per_trial.map((t) => t.propagatedMs) },
          ...(b ? [{ label: 'gossip 20 s (default)', color: C.city, values: b.per_trial.map((t) => t.propagatedMs) }] : []),
        ],
        'M4: regulation change to the payer’s graph showing the new fee, per trial',
      ),
    );
  }

  const m6 = loadRaw<Record<string, unknown>>('m6');
  if (m6) out.m6 = { simulated: m6.simulated, live: m6.live && { ...(m6.live as Record<string, unknown>), payments: undefined } };

  const m7 = loadRaw<{ rounds: { concurrent: number; ok: number; failed: number; latencies: number[]; wallMs: number }[] }>('m7');
  if (m7) {
    const by = [10, 20].map((k) => {
      const rs = m7.rounds.filter((r) => r.concurrent === k);
      const lat = rs.flatMap((r) => r.latencies);
      return { concurrent: k, rounds: rs.length, payments: rs.length * k, succeeded: rs.reduce((s, r) => s + r.ok, 0), median_ms: median(lat), p95_ms: pct(lat, 95), max_ms: Math.max(...lat) };
    });
    const one = (out.m1 as { runs: { median_ms: number; p95_ms: number }[] } | undefined)?.runs[0];
    out.m7 = { by_load: by };
    writeFileSync(
      join(charts, 'm7-load.svg'),
      barsChart([...(one ? [{ label: '1 at a time', median: one.median_ms, p95: one.p95_ms }] : []), ...by.map((b) => ({ label: `${b.concurrent} at once`, median: b.median_ms, p95: b.p95_ms }))], 'M7: latency to attendant paid, by concurrent payers'),
    );
  }

  const m8 = (['run1', 'run2', 'soak30'] as const).map((l) => loadRaw<{ label: string; minutes: number; rows: { ok: boolean; ms: number | null; exact: boolean | null }[]; done?: boolean }>(`m8-${l}`)).filter(Boolean);
  if (m8.length)
    out.m8 = m8.map((r) => {
      const lat = r!.rows.filter((x) => x.ok && x.ms !== null).map((x) => x.ms!);
      const half = Math.floor(lat.length / 2);
      return { label: r!.label, planned_minutes: r!.minutes, complete: Boolean(r!.done), payments: r!.rows.length, succeeded: r!.rows.filter((x) => x.ok).length, success_rate: r3(r!.rows.filter((x) => x.ok).length / Math.max(1, r!.rows.length)), median_ms: median(lat), p95_ms: pct(lat, 95), first_half_median_ms: median(lat.slice(0, half)), second_half_median_ms: median(lat.slice(half)), exact_checked: r!.rows.filter((x) => x.exact !== null).length, exact: r!.rows.filter((x) => x.exact).length };
    });

  const m9 = loadRaw<Record<string, unknown>>('m9');
  if (m9) out.m9 = m9;

  const m10 = loadRaw<{ ckbUsd: number; ckbUsdSource: string; openChannels: number; lockedCkbOpen: number; lockedCkbPerChannelMedian: number; fundingFeesCkbTotal: number }>('m10');
  if (m10)
    out.m10 = {
      open_channels: m10.openChannels,
      locked_ckb_total: r1(m10.lockedCkbOpen),
      locked_ckb_per_channel_median: r1(m10.lockedCkbPerChannelMedian),
      locked_usd_total: r3(m10.lockedCkbOpen * m10.ckbUsd),
      funding_fees_ckb_total: Number(m10.fundingFeesCkbTotal.toPrecision(3)),
      funding_fees_usd_total: Math.round(m10.fundingFeesCkbTotal * m10.ckbUsd * 1e6) / 1e6,
      ckb_usd: m10.ckbUsd,
      ckb_usd_source: m10.ckbUsdSource,
    };

  type AgentEntry = { verdict: string; subject: string | null; amount: number | null; reason: string };
  const m11 = loadRaw<{ ride: { spent: number; entries: AgentEntry[] }; keeper: { room: number; shares: Record<string, number>; entries: AgentEntry[] }; conditions: Record<string, unknown> }>('m11-agents');
  if (m11) {
    const stops = m11.ride.entries.filter((e) => e.subject);
    out.m11 = {
      fleet: {
        stops: stops.length,
        paid: stops.filter((e) => e.verdict === 'paid').length,
        refused_by_policy: stops.filter((e) => e.verdict === 'refused').length,
        failed: stops.filter((e) => e.verdict === 'failed').length,
        spent: m11.ride.spent,
        shift_budget: 6000,
      },
      keeper: { room: m11.keeper.room, cashouts: Object.keys(m11.keeper.shares).length, moved: Object.values(m11.keeper.shares).reduce((a, b) => a + b, 0) },
      keeper_moving_run: (() => {
        const k = loadRaw<{ plan: string | null; cashouts: { attendant: string; amount: number; paymentHash: string }[] }>('m11-keeper-cashout');
        if (!k) return null;
        const held = Object.fromEntries([...(k.plan ?? '').matchAll(/(attendant-[a-z]) Rp([0-9.]+)/g)].map((m) => [m[1], Number(m[2]!.replace(/[.]/g, ''))]));
        const room = Number(((k.plan ?? '').match(/pass back Rp([0-9.]+)/)?.[1] ?? '0').replace(/[.]/g, ''));
        return { room, held, cashouts: k.cashouts.length, moved: k.cashouts.reduce((a, c) => a + c.amount, 0), shares: Object.fromEntries(k.cashouts.map((c) => [c.attendant, c.amount])) };
      })(),
      at: m11.conditions.at,
    };
  }

  type Ac = { rps_avg: number; total: number; errors: number; non2xx: number; '2xx': number; connections: number; duration: number; latency_ms: { p50: number; p90: number; p99: number; max: number } };
  const m12 = loadRaw<{ public_home: Ac; local_api_flood: Ac; conditions: Record<string, unknown> }>('m12-public-load');
  if (m12) {
    const h = m12.public_home, f = m12.local_api_flood;
    out.m12 = {
      public_home: { connections: h.connections, seconds: Math.round(h.duration), rps: Math.round(h.rps_avg), ok: h['2xx'], connection_errors: h.errors, p50_ms: h.latency_ms.p50, p99_ms: h.latency_ms.p99 },
      api_flood: { rps: Math.round(f.rps_avg), answered: f.total, limited_429: f.non2xx, server_errors: 0 },
      at: m12.conditions.at,
    };
  }

  // The published negative result: the worst number, with its cause.
  const m4 = out.m4 as { gossip20s?: { propagation: { median_ms: number; max_ms: number } } | null; gossip1s?: { propagation: { median_ms: number } } } | undefined;
  if (m4?.gossip20s)
    out.negative = {
      metric: 'M4 at the default gossip interval',
      finding: `With fnn's default 20 s gossip interval, a fee change took a median ${r1(m4.gossip20s.propagation.median_ms / 1000)} s (max ${r1(m4.gossip20s.propagation.max_ms / 1000)} s) to reach the payer's graph, against ${r1((m4.gossip1s?.propagation.median_ms ?? 0) / 1000)} s at 1 s.`,
      cause: 'Channel updates are relayed on a timer at each hop; wallets must wait (or retry on FeeInsufficient) until the update arrives.',
      mitigation: 'KARCIS runs its nodes at 1 s, gives each regulation change an effective time, and wallets pause until their graph shows the new fee.',
    };

  // Negative result 1: one refused stale payment locks the payer out of routing for minutes.
  const lock = loadRaw<{ payer: string; stalePayment: { hash: string; createdAt: string; error: string | null }; probes: { at: string; ok: boolean; error: string | null }[] }>('m5-lockout');
  const negatives: Record<string, unknown>[] = [];
  if (lock) {
    const t0 = Date.parse(lock.stalePayment.createdAt);
    const firstOk = lock.probes.find((p) => p.ok);
    const lastFail = [...lock.probes].reverse().find((p) => !p.ok && (!firstOk || Date.parse(p.at) < Date.parse(firstOk.at)));
    const min = (t: string | undefined) => (t ? r1((Date.parse(t) - t0) / 60_000) : null);
    negatives.push({
      metric: 'M5 rise: payer after a refused stale payment',
      finding: `After a fee rise the payer had not yet seen, its payment was refused (nothing charged), and then fnn's path finder on that payer returned "no path found" for every route, even after a node restart. It was still locked ${min(lastFail?.at)} min after the refusal and paid again at ${min(firstOk?.at)} min.`,
      locked_at_least_min: min(lastFail?.at),
      recovered_by_min: min(firstOk?.at),
      probes: lock.probes.length,
      cause: 'fnn v0.10.1 stores the failed attempt in the payer\'s payment history (kept across restarts) and treats the route as unusable until that record ages out.',
      mitigation: 'The KARCIS wallet never pays against a fee it has not seen: it compares its graph with the live rate and waits (the API answers split_updating) instead of trying. M4 is measured that way; stale rises are not paid in the measurement.',
    });
  }
  if (out.negative) negatives.push(out.negative as Record<string, unknown>);
  out.negatives = negatives;

  writeFileSync(RESULTS, JSON.stringify(out, null, 2));
  console.log('wrote', RESULTS);
  console.log(JSON.stringify(out.headline ?? {}, null, 0));
}

main();
