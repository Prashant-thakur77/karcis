/**
 * M11 (keeper): the most recent liquidity-keeper run that moved money on testnet, read back from the agent log.
 * Each cash-out is a real Fiber payment (attendant -> city -> supervisor -> hub at fee 0); its hash is kept.
 * Usage: npx tsx measure/m11-keeper.ts [apiBase]
 */
import { conditions, saveRaw } from './common.js';

interface Entry { agent: string; runId: string; verdict: string; subject: string | null; amount: number | null; reason: string; paymentHash: string | null; at: number }
const base = process.argv[2] ?? 'http://127.0.0.1:8787';
const { log } = (await (await fetch(base + '/api/agents')).json()) as { log: Entry[] };
const runs = new Map<string, Entry[]>();
for (const e of log) if (e.agent === 'keeper') runs.set(e.runId, [...(runs.get(e.runId) ?? []), e]);
const moved = [...runs.values()].find((r) => r.some((e) => e.verdict === 'cashout'));
if (!moved) throw new Error('no keeper run with a cash-out in the log');
const cashouts = moved.filter((e) => e.verdict === 'cashout').map((e) => ({ attendant: e.subject, amount: e.amount, paymentHash: e.paymentHash, at: e.at }));
const plan = moved.find((e) => e.verdict === 'skip' && e.reason.startsWith('Attendants hold'))?.reason ?? null;
saveRaw('m11-keeper-cashout', { conditions: await conditions(), runId: moved[0]!.runId, plan, cashouts });
console.log(JSON.stringify({ cashouts, plan }));
process.exit(0);
