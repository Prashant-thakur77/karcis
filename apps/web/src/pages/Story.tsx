import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLive, type Config } from '../api';
import { Perf, Semanggi, Stamp } from '../art';
import { Lines, useReveal } from '../shell';
import { secs, useResults, type Run } from '../results';
import { useT, type Lang } from '../i18n';

/** Seconds as the current language writes them: "0.42 s" in English, "0,42 dtk" in Indonesian. */
const sx = (lang: Lang, ms: number | null | undefined) => (lang === 'id' ? secs(ms).replace('.', ',').replace(/ s$/, ' dtk') : secs(ms));
/** A raw decimal from the data, with a decimal comma in Indonesian. */
const dec = (lang: Lang, n: number | string) => (lang === 'id' ? String(n).replace('.', ',') : String(n));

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
  const { lang } = useT();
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
            {unit === 'ms' ? sx(lang, r.value) : r.value.toLocaleString(lang === 'id' ? 'id-ID' : 'en')}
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
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  return (
    <div className="scroll-x">
      <table tabIndex={0}>
        <thead>
          <tr>
            <th>{L('Kampanye', 'Campaign')}</th>
            <th className="num">{L('Pembayaran', 'Payments')}</th>
            <th className="num">{L('Berhasil', 'Succeeded')}</th>
            <th className="num">{L('Median', 'Median')}</th>
            <th className="num">p95</th>
            <th className="num">p99</th>
            <th className="num">{L('Maks', 'Max')}</th>
            <th className="num">{L('Tepat', 'Exact')}</th>
            <th className="num">{L('Kelebihan tagih', 'Overcharged')}</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.label}>
              <td>{r.label}</td>
              <td className="num">{r.n}</td>
              <td className="num">{r.succeeded}</td>
              <td className="num">{sx(lang, r.median_ms)}</td>
              <td className="num">{sx(lang, r.p95_ms)}</td>
              <td className="num">{sx(lang, r.p99_ms)}</td>
              <td className="num">{sx(lang, r.max_ms)}</td>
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
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  return (
    <div className="story">
      <StoryHead
        ink="pink"
        eyebrow={L('Terukur di CKB testnet', 'Measured on CKB testnet')}
        title={lang === 'id' ? ['Terukur'] : ['Measured']}
        lead={
          lang === 'id' ? (
            <>
              Setiap angka di situs ini dibaca dari <code>measure/results.json</code>, yang ditulis oleh skrip pengukuran dari data mentah uji coba. Uji coba penyetelan ikut ditampilkan,
              tetapi angka utama berasal dari kampanye terpisah yang dijalankan setelah kode dibekukan.
            </>
          ) : (
            <>
              Every number on this site is read from <code>measure/results.json</code>, written by the measurement scripts from raw runs. Tuning runs are shown but the headline is a held-out
              campaign run after the code was frozen.
            </>
          )
        }
      />
      {!r ? (
        <div className="proof proof-wait">
          <p className="muted">{L('Memuat results.json…', 'Loading results.json…')}</p>
        </div>
      ) : (
      <div className="proof">
        {r?.conditions && (
          <p className="proof-cond">
            {L('Kondisi', 'Conditions')}: fnn {r.conditions.fnn} · {r.conditions.network} · {r.conditions.topology} · {r.conditions.machine} · gossip {r.conditions.gossipIntervalMs} ms
            {r.generatedAt
              ? L(
                  ` · hasil ditulis ${new Date(r.generatedAt).toLocaleString('id-ID', { timeZone: 'UTC' })} UTC`,
                  ` · results written ${new Date(r.generatedAt).toUTCString()}`,
                )
              : ''}
          </p>
        )}
        <Block id="m1" no="M1" title={L('Dari ketuk sampai saldo jukir', "Tap to the attendant's balance")}>
          {r?.headline &&
            (lang === 'id' ? (
              <p className="proof-big">
                <b>{dec(lang, r.headline.median_s.toFixed(2))} dtk</b> median dari {r.headline.n} pembayaran di kampanye terpisah (p95 {dec(lang, r.headline.p95_s.toFixed(2))} dtk). Saat ini:{' '}
                {r.m1?.baseline === 'at the latest 24 hours (H+1), agency head, 1 Sep 2026 (E4)' ? 'paling lambat 24 jam (H+1), kepala dinas, 1 Sep 2026 (E4)' : (r.m1?.baseline ?? 'hingga 24 jam')}.
              </p>
            ) : (
              <p className="proof-big">
                <b>{r.headline.median_s.toFixed(2)} s</b> median over {r.headline.n} held-out payments (p95 {r.headline.p95_s.toFixed(2)} s). Today: {r.m1?.baseline ?? 'up to 24 hours'}.
              </p>
            ))}
          <RunTable runs={runs} />
          <p className="small muted">
            {L(
              'Diukur dari respons pindai sampai node jukir melaporkan tagihan lunas. Status dicek setiap 100 ms, jadi setiap nilai bisa memuat selisih hingga 0,1 dtk dari pengecekan itu.',
              'Timed from the scan response to the attendant node reporting the invoice paid; polled every 100 ms, so values carry up to 0.1 s of polling.',
            )}
          </p>
        </Block>
        <Block id="m2" no="M2" title={L('Tepat sampai rupiah, tidak pernah di atas tarif', 'Exact to the rupiah, never above the tariff')}>
          {r?.m2 && (
            <p className="proof-big">
              <b>
                {r.m2.exact}/{r.m2.checked}
              </b>{' '}
              {L('pembagian cocok dengan peraturan di setiap node', 'splits matched the regulation on every node')} · <b>{r.m2.overcharges}</b> {L('kelebihan tagih', 'overcharges')}
            </p>
          )}
        </Block>
        {r?.m3 && (
          <Block id="m3" no="M3" title={L('Tidak ada yang menahan uang jukir', "Nobody holds the attendant's money")}>
            <p className="proof-big">
              <b>{Math.round(r.m3.rate * 100)}%</b> {L('dari', 'of')} {r.m3.n} {L('pembayaran', 'payments')}
            </p>
            <p className="small">
              {r.m3.definition}. {L('Pembanding', 'Baseline')}: {r.m3.baseline}
            </p>
          </Block>
        )}
        {g1 && (
        <Block id="m4" no="M4" title={L('Perubahan peraturan sampai ke pembayaran berikutnya', 'A regulation change reaches the next payment')}>
          <Bars
            rows={[
              ...(g1 ? [{ label: L('Gossip 1 dtk (KARCIS): pembayar melihat biaya baru', 'Gossip 1 s (KARCIS): payer sees new fee'), value: g1.propagation.median_ms, color: 'var(--att-fill)' }] : []),
              ...(g1?.first_correct_payment ? [{ label: L('Gossip 1 dtk: pembayaran pertama dengan pembagian baru', 'Gossip 1 s: first payment split the new way'), value: g1.first_correct_payment.median_ms, color: 'var(--city-fill)' }] : []),
              ...(g20 ? [{ label: L('Gossip 20 dtk (bawaan fnn): pembayar melihat biaya baru', 'Gossip 20 s (fnn default): payer sees new fee'), value: g20.propagation.median_ms, color: 'var(--ink-3)' }] : []),
              ...(g20?.first_correct_payment ? [{ label: L('Gossip 20 dtk: pembayaran pertama dengan pembagian baru', 'Gossip 20 s: first payment split the new way'), value: g20.first_correct_payment.median_ms, color: 'var(--ink-2)' }] : []),
            ]}
          />
          {lang === 'id' ? (
            <p className="small muted">
              Median dari {g1?.trials ?? '–'} percobaan pada 1 dtk dan {g20?.trials ?? '–'} pada 20 dtk, bergantian antara 50/40/10 dan 40/50/10 di tiga kanal Pemkot. Dompet baru membayar
              setelah graf miliknya sendiri menunjukkan biaya baru.
            </p>
          ) : (
            <p className="small muted">
              Medians over {g1?.trials ?? '–'} trials at 1 s and {g20?.trials ?? '–'} at 20 s, alternating 50/40/10 and 40/50/10 on the three city channels. The wallet pays once its own graph shows
              the new fee.
            </p>
          )}
        </Block>
        )}
        {s1 && (
        <Block id="m5" no="M5" title={L('Biaya usang ditolak, tidak ditagih lebih', 'A stale fee is refused, not overcharged')}>
          {s1 &&
            (lang === 'id' ? (
              <p className="proof-big">
                Penurunan biaya yang dibayar dengan biaya lama: <b>{s1.drop.refused_nothing_charged}</b> dari {s1.drop.trials} ditolak, tidak ada yang ditagih · kelebihan tagih{' '}
                <b>{s1.drop.overcharges}</b>
              </p>
            ) : (
              <p className="proof-big">
                Fee drops paid with the old fee: <b>{s1.drop.refused_nothing_charged}</b> of {s1.drop.trials} refused, nothing charged · overcharges <b>{s1.drop.overcharges}</b>
              </p>
            ))}
          {lang === 'id' ? (
            <p className="small">
              Batas biaya adalah tarif dikurangi bagian jukir. Jadi rute yang biayanya tidak lagi muat ditolak oleh node milik pembayar sendiri sebelum ada uang yang berpindah. Kenaikan biaya
              dibahas di hasil negatif di bawah.
            </p>
          ) : (
            <p className="small">
              The fee cap is tariff minus the attendant&apos;s share, so a route whose fees no longer fit is refused by the payer&apos;s own node before anything moves. Fee rises are covered
              by the negative result below.
            </p>
          )}
        </Block>
        )}
        {r?.m6 && (
          <Block id="m6" no="M6" title={L('Mode kuota: setoran Pemkot lebih dulu', "Quota mode: the city's deposit first")}>
            <Bars
              unit="n"
              rows={(r.m6.simulated ?? []).map((q) => ({
                label: L(`Setoran Rp${q.deposit.toLocaleString('id-ID')}`, `Deposit Rp${q.deposit.toLocaleString('id-ID')}`),
                value: q.depositCoveredAtVehicle,
                color: 'var(--city-fill)',
                note: L(`dari ${q.vehicles} kendaraan`, `vehicles of ${q.vehicles}`),
              }))}
            />
            {lang === 'id' ? (
              <p className="small muted">
                Satu hari yang disimulasikan dengan {r.m6.simulated?.[0]?.vehicles ?? '–'} kendaraan; setiap pembayaran tepat. Pada uji coba langsung, satu kanal jukir diubah ke biaya 0
                setelah setoran terpenuhi.
              </p>
            ) : (
              <p className="small muted">Simulated day of {r.m6.simulated?.[0]?.vehicles ?? '–'} vehicles; every payment exact. The live run switched one attendant channel to fee 0 once the deposit was met.</p>
            )}
          </Block>
        )}
        {load.length > 0 && (
          <Block id="m7" no="M7" title={L('Banyak pengendara sekaligus', 'Many motorists at once')}>
            <Bars
              rows={load.map((b) => ({
                label: L(`${b.concurrent} sekaligus: ${b.succeeded}/${b.payments} lunas`, `${b.concurrent} at once: ${b.succeeded}/${b.payments} paid`),
                value: b.median_ms,
                color: 'var(--sup-fill)',
                note: `p95 ${sx(lang, b.p95_ms)}`,
              }))}
            />
          </Block>
        )}
        {r?.m8?.length ? (
          <Block id="m8" no="M8" title={L('Uji ketahanan', 'Soak')}>
            {r.m8.map((s) =>
              lang === 'id' ? (
                <p key={s.label} className="small">
                  {s.label}: {s.payments} pembayaran selama {s.planned_minutes} menit{s.complete ? '' : ' (berhenti lebih awal)'}, {s.succeeded} berhasil, median {sx(lang, s.median_ms)}, p95{' '}
                  {sx(lang, s.p95_ms)}.
                </p>
              ) : (
                <p key={s.label} className="small">
                  {s.label}: {s.payments} payments over {s.planned_minutes} min{s.complete ? '' : ' (stopped early)'}, {s.succeeded} succeeded, median {secs(s.median_ms)}, p95 {secs(s.p95_ms)}.
                </p>
              ),
            )}
          </Block>
        ) : null}
        {r?.m10 && (
          <Block id="m10" no="M10" title={L('Biaya kanal secara on-chain', 'What the channels cost on chain')}>
            {lang === 'id' ? (
              <>
                <p className="proof-big">
                  <b>{r.m10.open_channels}</b> kanal · total <b>{dec(lang, r.m10.funding_fees_ckb_total)} CKB</b> untuk biaya pendanaan · {r.m10.locked_ckb_total.toLocaleString('id-ID')} CKB
                  terkunci sebagai kapasitas (kembali saat kanal ditutup)
                </p>
                <p className="small muted">
                  Dengan harga {dec(lang, r.m10.ckb_usd)} USD per CKB ({r.m10.ckb_usd_source}), biaya pendanaan itu berjumlah{' '}
                  {r.m10.funding_fees_usd_total > 0 ? `sekitar $${dec(lang, r.m10.funding_fees_usd_total)}` : 'kurang dari sepersejuta dolar AS'}. Pembayarannya sendiri tidak dikenai biaya
                  on-chain apa pun.
                </p>
              </>
            ) : (
              <>
                <p className="proof-big">
                  <b>{r.m10.open_channels}</b> channels · <b>{r.m10.funding_fees_ckb_total} CKB</b> in funding fees in total · {r.m10.locked_ckb_total.toLocaleString('en')} CKB locked as
                  capacity (returned on close)
                </p>
                <p className="small muted">
                  At {r.m10.ckb_usd} USD per CKB ({r.m10.ckb_usd_source}), the funding fees came to {r.m10.funding_fees_usd_total > 0 ? `about $${r.m10.funding_fees_usd_total}` : 'less than a millionth of a US dollar'}. Payments themselves cost nothing on chain.
                </p>
              </>
            )}
          </Block>
        )}
        <section className="proof-neg">
          <Stamp color="var(--red)" rotate={-4}>
            {L('Hasil negatif', 'Negative results')}
          </Stamp>
          {negs.map((n) => (
            <div key={n.metric} className="neg">
              <h3>{n.metric}</h3>
              <p>{n.finding}</p>
              <p className="small">
                <b>{L('Penyebab:', 'Cause:')}</b> {n.cause}
              </p>
              <p className="small">
                <b>{L('Yang dilakukan KARCIS:', 'What KARCIS does:')}</b> {n.mitigation}
              </p>
            </div>
          ))}
          {!negs.length && <p className="muted">{r ? L('Belum ada di results.json.', 'Not in results.json yet.') : L('Memuat…', 'Loading…')}</p>}
        </section>
      </div>
      )}
    </div>
  );
}

/** Indonesian for the server's live/mocked list, matched exactly; anything else shows as the server wrote it. */
const LVM_ID: Record<string, string> = {
  'Every payment: a real Fiber payment on CKB testnet (fnn v0.10.1) over 4 hops': 'Setiap pembayaran: pembayaran Fiber sungguhan di CKB testnet (fnn v0.10.1) melalui 4 lompatan',
  "Each party's share: the routing fee its own node keeps, read back from list_channels": 'Bagian setiap pihak: biaya routing yang disimpan node miliknya sendiri, dibaca ulang dari list_channels',
  'Split changes: update_channel on the city node, spread by gossip': 'Perubahan pembagian: update_channel di node Pemkot, disebarkan lewat gossip',
  'Quota mode: the city fee set to 0 by update_channel once the deposit is covered': 'Mode kuota: biaya Pemkot diatur ke 0 lewat update_channel setelah setoran terpenuhi',
  'Cash-out and redemption legs: real Fiber payments back towards the hub': 'Pencairan dan penukaran: pembayaran Fiber sungguhan kembali ke arah hub',
  'Receipts: payment hash, per-hop amounts, node pubkeys and channel outpoints': 'Struk: hash pembayaran, jumlah per lompatan, kunci publik node dan outpoint kanal',
  'Rupiah: tIDR is a self-issued xUDT test token (1 unit = Rp1), not rupiah and not e-money': 'Rupiah: tIDR adalah token uji xUDT yang diterbitkan sendiri (1 unit = Rp1), bukan rupiah dan bukan uang elektronik',
  'Top-up: no bank or QRIS money comes in; demo wallets are pre-funded with tIDR': 'Isi saldo: tidak ada uang bank atau QRIS yang masuk; dompet demo sudah diisi tIDR lebih dulu',
  "Bank cash-out: the bank transfer to the attendant's account is simulated": 'Pencairan ke bank: transfer bank ke rekening jukir disimulasikan',
  'Hosted demo wallets: judge personas pay from motorist nodes run by KARCIS': 'Dompet demo yang di-hosting: persona juri membayar dari node pengendara yang dijalankan KARCIS',
  'Hosted attendant nodes: each attendant has its own key, but the nodes run on our server': 'Node jukir yang di-hosting: setiap jukir punya kuncinya sendiri, tetapi node-nya berjalan di server kami',
};

export function AboutPage() {
  const { data: config } = useLive<Config>('/config', 60_000);
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  return (
    <div className="story">
      <StoryHead
        ink="vest"
        eyebrow={L('Mengapa Surabaya', 'Why Surabaya')}
        title={lang === 'id' ? ['Bayar', 'jukir dulu'] : ['Pay the', 'jukir first']}
        lead={L(
          'Surabaya punya sekitar 1.749 jukir parkir tepi jalan. Sejak sistem kota menjadi digital, bagian mereka baru sampai setelah Pemkot memungutnya. KARCIS membayar jukir di dalam pembayaran yang sama.',
          'Surabaya has about 1,749 street-parking attendants. Since the city went digital, their share reaches them after the city has collected it. KARCIS pays the attendant inside the same payment.',
        )}
      />
      <div className="about">
        <section className="about-row">
          <h2 className="h2">{L('Apa yang terjadi', 'What happened')}</h2>
          {lang === 'id' ? (
            <ol className="timeline">
              <li>
                <b>Jan 2024</b> Parkir QR diluncurkan dengan 60% untuk Pemkot, 35% untuk jukir, 5% untuk korlap. Para jukir bilang 35% terlalu kecil.
              </li>
              <li>
                <b>2025</b> Pembagiannya 70/20/10. Peraturan 2026 menetapkan 50/40/10: 40% untuk jukir.
              </li>
              <li>
                <b>Apr–Jun 2026</b> 711, lalu 926, dari 1.749 jukir aktif di sistem digital.
              </li>
              <li>
                <b>31 Agu 2026</b> Para jukir berunjuk rasa menuntut bayaran di hari yang sama. Kepala dinas menjawab bahwa bagian mereka tiba paling lambat 24 jam setelah dipungut.
              </li>
            </ol>
          ) : (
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
          )}
          <p className="small muted">{L('Sumber beserta tautannya ada di docs/evidence.md di repositori.', 'Sources are listed with links in docs/evidence.md in the repository.')}</p>
        </section>
        <Perf color="var(--line)" />
        <section className="about-row">
          <h2 className="h2">{L('Apa yang diubah KARCIS', 'What KARCIS changes')}</h2>
          <div className="about-cols">
            <div>
              <Semanggi size={44} color="var(--att-fill)" />
              <h3>{L('Jukir memegang bagiannya sendiri', 'The attendant holds his share')}</h3>
              {lang === 'id' ? (
                <p>Di node miliknya sendiri, dalam pembayaran yang sama dengan ketukan pengendara. Tidak ada pihak lain yang memegangnya untuk dia, dan dia bisa mencairkannya dengan biaya 0.</p>
              ) : (
                <p>On his own node, in the same payment as the motorist&apos;s tap. Nobody holds it for him, and he can cash out at fee 0.</p>
              )}
            </div>
            <div>
              <Semanggi size={44} color="var(--city-fill)" />
              <h3>{L('Pemkot menetapkan aturan sebagai besaran biaya', 'The city sets the rule as a rate')}</h3>
              {lang === 'id' ? (
                <p>Peraturan baru cukup berupa satu besaran biaya di kanal Pemkot, dengan waktu mulai berlaku. Pemkot menyimpan bagiannya saat meneruskan pembayaran.</p>
              ) : (
                <p>A new regulation is one fee rate on the city&apos;s channels, with an effective time. The city keeps its share as it forwards.</p>
              )}
            </div>
            <div>
              <Semanggi size={44} color="var(--sup-fill)" />
              <h3>{L('Korlap dibayar per kendaraan', 'The supervisor is paid per car')}</h3>
              <p>{L('Node-nya meneruskan pembayaran dan menyimpan biayanya. Tidak ada amplop di akhir hari.', 'His node forwards and keeps its fee: no envelope at the end of the day.')}</p>
            </div>
          </div>
        </section>
        <Perf color="var(--line)" />
        <section className="about-row">
          <h2 className="h2">{L('Langsung dan disimulasikan', 'Live and mocked')}</h2>
          <div className="about-cols two">
            <div>
              <Stamp color="var(--city)" rotate={-3}>
                {L('Langsung di testnet', 'Live on testnet')}
              </Stamp>
              <ul>{config?.liveVsMocked.live.map((x) => <li key={x}>{lang === 'id' ? (LVM_ID[x] ?? x) : x}</li>)}</ul>
            </div>
            <div>
              <Stamp color="var(--red)" rotate={3}>
                {L('Disimulasikan', 'Mocked')}
              </Stamp>
              <ul>{config?.liveVsMocked.mocked.map((x) => <li key={x}>{lang === 'id' ? (LVM_ID[x] ?? x) : x}</li>)}</ul>
            </div>
          </div>
        </section>
        <Perf color="var(--line)" />
        <section className="about-row">
          <h2 className="h2">{L('Langkah berikutnya', 'What comes next')}</h2>
          {lang === 'id' ? (
            <p>
              Jukir memegang kunci mereka sendiri di HP masing-masing; aset rupiah berizin sebagai pengganti tIDR; satu jalan percontohan bersama dinas kota dan banknya. Kode, hasil pengukuran,
              dan panduan operasional ada di repositori.
            </p>
          ) : (
            <p>
              Attendants holding their own keys on their phones; a licensed rupiah asset in place of tIDR; one pilot street with the city agency and its bank. The code, the measurements
              and the runbook are in the repository.
            </p>
          )}
          <Link className="cta-ink" to="/stage" viewTransition>
            {L('Coba demo langsung →', 'Try the live demo →')}
          </Link>
        </section>
      </div>
    </div>
  );
}

export function NotFound() {
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  return (
    <div className="story">
      <section className="story-head ch-kerb nf">
        <p className="eyebrow">404</p>
        <h1 className="giant">{L('Bukan tempat parkir', 'No parking here')}</h1>
        <p className="story-lead">
          {L('Halaman ini tidak punya jukir. Karcis yang Anda cari mungkin sudah disobek.', 'This page has no attendant. The ticket you are looking for may have been torn off already.')}
        </p>
        <Stamp color="var(--red)" rotate={-8}>
          DILARANG PARKIR
        </Stamp>
        <p>
          <Link className="cta-ink" to="/" viewTransition>
            {L('Kembali ke awal →', 'Back to the start →')}
          </Link>
        </p>
      </section>
    </div>
  );
}
