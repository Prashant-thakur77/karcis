import { useEffect, useState } from 'react';

const VERSION = '0.1.0';
const RELEASE = 'v0.7.0';
const TARBALL = `https://github.com/Prashant-thakur77/karcis/releases/download/${RELEASE}/fiber-split-${VERSION}.tgz`;
const ORIGIN = typeof window === 'undefined' ? 'https://karcis.prashantthakur.dev' : window.location.origin;

const EXAMPLES = [
  { label: 'Parking (live)', price: 2000, parties: 'supervisor:10,city:50,attendant:40' },
  { label: 'Motorbike taxi', price: 15000, parties: 'cooperative:5,platform:15,driver:80' },
  { label: 'Four parties', price: 10000, parties: 'association:5,owner:20,platform:15,driver:60' },
  { label: 'Two parties', price: 5000, parties: 'marketplace:10,seller:90' },
  { label: 'Not exact', price: 2005, parties: 'supervisor:10,city:50,attendant:40' },
];

const ENDPOINTS: [string, string][] = [
  ['GET /api/v1/split?price=&parties=', 'Plan a split for any 2 to 8 parties: rates, fees, exactness, nearest exact prices and RPC params. Open to any origin.'],
  ['GET /api/receipts?limit=50', 'The latest public receipts.'],
  ['GET /api/receipts/:hash', 'One receipt: what each hop carried and kept, read back from each node.'],
  ['GET /api/attendant/attendant-a/statement?days=30', "An attendant's income statement with its SHA-256 digest."],
  ['GET /api/attendant/attendant-a/statement.csv', 'The same statement as the CSV a lender checks on /verify.'],
  ['GET /api/results', 'Every measured number behind the docs.'],
  ['GET /api/config', 'Nodes, presets, tariffs, and what is live or mocked.'],
  ['GET /api/events', 'Server-sent events: payments, split changes and cash-outs as they happen.'],
];

const LIB = `import { planSplit, FiberNode } from 'fiber-split';

// Route order from the payer: forwarders first, the recipient last.
const plan = planSplit(15_000, [
  { name: 'cooperative', percent: 5 },
  { name: 'platform', percent: 15 },
  { name: 'driver', percent: 80 },
]);

plan.exact;              // true
plan.recipient.amount;   // 12000, the driver's invoice
plan.forwarders;         // cooperative keeps 750, platform keeps 2250, with their fee rates

// Each forwarder sets its rate once; then the payer pays with the plan's fee budget,
// so a stale fee makes the payment fail instead of overcharging.
await new FiberNode(platformRpc).setRate(platformToDriverChannel, plan.forwarders[1].rate);
const { invoice_address } = await new FiberNode(driverRpc).invoice(plan, { currency: 'Fibt' });
await new FiberNode(payerRpc).pay(invoice_address, plan);`;

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="chip-btn dev-copy"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      {done ? 'Copied' : 'Copy'}
    </button>
  );
}

function Code({ children, label }: { children: string; label: string }) {
  return (
    <div className="dev-code">
      <pre className="uses-code" tabIndex={0} aria-label={label}>
        {children}
      </pre>
      <Copy text={children} />
    </div>
  );
}

interface Plan {
  exact: boolean;
  reason?: string;
  price: number;
  recipient: { name: string; amount: number; percent: number };
  forwarders: { name: string; percent: number; rate: number; fee: number }[];
  maxFeeAmount: number;
  nearestExactPrices: number[];
  error?: string;
  message?: string;
}

/** Developer docs: the fiber-split package, its CLI and the public API, with a live playground. */
export default function DevelopersPage() {
  const [price, setPrice] = useState(EXAMPLES[0]!.price);
  const [parties, setParties] = useState(EXAMPLES[0]!.parties);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [raw, setRaw] = useState('');
  const url = `/api/v1/split?price=${price}&parties=${encodeURIComponent(parties)}`;

  useEffect(() => {
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(url, { signal: ctl.signal })
        .then((r) => r.json())
        .then((j: Plan) => {
          setPlan(j);
          setRaw(JSON.stringify(j, null, 2));
        })
        .catch((e: Error) => {
          if (e.name !== 'AbortError') setPlan({ error: 'network', message: 'Could not reach the API. Try again in a moment.' } as Plan);
        });
    }, 250);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [url]);

  const cli = `npx --yes ${TARBALL} ${price} ${parties.split(',').map((s) => s.trim()).join(' ')}`;

  return (
    <div className="stack dev">
      <div>
        <div className="kicker">Developers</div>
        <h1 className="page-title">Build your own split on Fiber</h1>
        <p className="lead-app">
          The maths that splits every KARCIS payment is a small open package, <code>fiber-split</code>. Give it a price and the parties on the route, and it tells you the fee rate each node must
          set, whether every share comes out exact, and the <code>update_channel</code> and <code>send_payment</code> parameters to run it. It works for 2 to 8 parties and any Fiber token.
        </p>
      </div>

      <section className="card stack" aria-labelledby="try">
        <h2 className="h-card" id="try" style={{ margin: 0 }}>
          Try the API
        </h2>
        <div className="uses-presets" role="group" aria-label="Examples">
          {EXAMPLES.map((x) => (
            <button
              key={x.label}
              className={`chip-btn${x.price === price && x.parties === parties ? ' on' : ''}`}
              aria-pressed={x.price === price && x.parties === parties}
              onClick={() => {
                setPrice(x.price);
                setParties(x.parties);
              }}
            >
              {x.label}
            </button>
          ))}
        </div>
        <div className="dev-form">
          <label className="uses-field">
            <span>Price (smallest unit)</span>
            <input type="number" min={1} value={price} onChange={(e) => setPrice(Math.max(1, Math.round(Number(e.target.value)) || 1))} />
          </label>
          <label className="uses-field">
            <span>Parties in route order, name:percent, recipient last</span>
            <input value={parties} onChange={(e) => setParties(e.target.value.slice(0, 300))} spellCheck={false} />
          </label>
        </div>
        <div className="small mono dev-url">
          GET {ORIGIN}
          {url}
        </div>

        <div aria-live="polite" className="stack">
          {plan?.error ? (
            <div className="banner bad small">{plan.message}</div>
          ) : plan ? (
            <>
              <div className="row between">
                <b>
                  {plan.forwarders.length + 1} parties, price {plan.price.toLocaleString('en-US')}
                </b>
                <span className={`badge ${plan.exact ? 'ok' : 'warn'}`}>{plan.exact ? 'exact' : 'not exact'}</span>
              </div>
              <ol className="uses-route" style={{ gridTemplateColumns: `repeat(${plan.forwarders.length + 2}, 1fr)` }}>
                <li>
                  <b>Payer</b>
                  <span>sends {plan.price.toLocaleString('en-US')}</span>
                </li>
                {plan.forwarders.map((f) => (
                  <li key={f.name}>
                    <b>{f.name}</b>
                    <span>
                      keeps {f.fee.toLocaleString('en-US')} · {f.rate.toLocaleString('en-US')} ppm
                    </span>
                  </li>
                ))}
                <li className="end">
                  <b>{plan.recipient.name}</b>
                  <span>invoice {plan.recipient.amount.toLocaleString('en-US')}</span>
                </li>
              </ol>
              {!plan.exact && (
                <div className="small">
                  {plan.reason}. Nearest exact prices: {plan.nearestExactPrices.map((p) => p.toLocaleString('en-US')).join(', ') || 'none within 5,000'}.
                </div>
              )}
              <details>
                <summary>Full JSON response</summary>
                <Code label="API response">{raw}</Code>
              </details>
            </>
          ) : (
            <div className="small muted">Loading…</div>
          )}
        </div>
      </section>

      <section className="card stack" aria-labelledby="install">
        <h2 className="h-card" id="install" style={{ margin: 0 }}>
          Install
        </h2>
        <p className="small">The package has no dependencies and runs on Node 18 or later and in the browser. Install it from the release:</p>
        <Code label="Install command">{`npm install ${TARBALL}`}</Code>
        <p className="small">Or run the command line tool without installing. It prints the plan for the split above; add --json for the full plan.</p>
        <Code label="Command line">{cli}</Code>
      </section>

      <section className="card stack" aria-labelledby="lib">
        <h2 className="h-card" id="lib" style={{ margin: 0 }}>
          Use it in code
        </h2>
        <Code label="Library example">{LIB}</Code>
        <p className="small muted">
          Use <code>send_payment</code> with the plan&apos;s fee budget. <code>send_payment_with_router</code> has no fee budget and fails on routes like this. Rates are rounded down because Fiber rounds
          each fee up; the tests check every whole-percent three-party split against the maths behind the live payments.
        </p>
      </section>

      <section className="card stack" aria-labelledby="endpoints">
        <h2 className="h-card" id="endpoints" style={{ margin: 0 }}>
          Public read endpoints
        </h2>
        <div className="scroll-x" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Endpoint</th>
                <th scope="col">Returns</th>
              </tr>
            </thead>
            <tbody>
              {ENDPOINTS.map(([e, d]) => (
                <tr key={e}>
                  <td className="mono small">{e}</td>
                  <td className="small">{d}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">
          All endpoints are read-only and rate-limited. Amounts are in tIDR, a CKB testnet token where 1 unit stands for Rp1. Source and docs:{' '}
          <a href="https://github.com/Prashant-thakur77/karcis/tree/main/packages/fiber-split">packages/fiber-split</a>.
        </p>
      </section>
    </div>
  );
}
