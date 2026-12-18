/**
 * The motorist's top-up, simulated end to end: pick an amount, see a payment code, confirm. No QRIS provider is
 * connected and no money moves; the code holds plain text, so a real banking app cannot pay it.
 */
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { api, rp } from './api';
import { MockBadge } from './components';
import { useT } from './i18n';

const AMOUNTS = [20_000, 50_000, 100_000];
const VALID_S = 300;

type Step = { k: 'amount' } | { k: 'code'; amount: number; ref: string; until: number } | { k: 'busy'; amount: number } | { k: 'done'; amount: number; id: number } | { k: 'error'; message: string };

export function TopUpSheet({ persona, onClose }: { persona: 'motorist-1' | 'motorist-2'; onClose: () => void }) {
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  const [step, setStep] = useState<Step>({ k: 'amount' });
  const [svg, setSvg] = useState('');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (step.k !== 'code') return;
    // Plain text, not a payment payload: scanning it with a bank app does nothing.
    QRCode.toString(`KARCIS SIMULATED TOP-UP ${step.ref} ${persona} Rp${step.amount}. Not a payment code.`, {
      type: 'svg',
      margin: 1,
      width: 220,
      color: { dark: '#16130f', light: '#ffffff' },
    }).then(setSvg);
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [step, persona]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function confirm(amount: number) {
    setStep({ k: 'busy', amount });
    try {
      const r = await api<{ id: number }>(`/motorist/${persona}/topup`, { amount });
      setStep({ k: 'done', amount, id: r.id });
    } catch (e) {
      setStep({ k: 'error', message: (e as Error).message });
    }
  }

  const left = step.k === 'code' ? Math.max(0, Math.ceil((step.until - now) / 1000)) : 0;

  return (
    <div className="qr-sheet topup-sheet" role="dialog" aria-modal="true" aria-label={L('Isi saldo', 'Top up')}>
      <div className="topup-card stack">
        <div className="row between">
          <h2 className="h-card" style={{ margin: 0 }}>
            {L('Isi saldo parkir', 'Top up parking balance')}
          </h2>
          <MockBadge>{L('simulasi', 'simulated')}</MockBadge>
        </div>

        {step.k === 'amount' && (
          <>
            <div className="small muted">
              {L(
                'Pilih jumlah. Di versi ini tidak ada penyedia QRIS yang tersambung dan tidak ada uang yang berpindah.',
                'Pick an amount. In this build no QRIS provider is connected and no money moves.',
              )}
            </div>
            <div className="topup-amounts">
              {AMOUNTS.map((a) => (
                <button key={a} className="btn big-tap" onClick={() => setStep({ k: 'code', amount: a, ref: `TU${Date.now().toString(36).toUpperCase()}`, until: Date.now() + VALID_S * 1000 })}>
                  {rp(a)}
                </button>
              ))}
            </div>
          </>
        )}

        {step.k === 'code' && (
          <>
            <div className="topup-code">
              <div className="topup-stamp" aria-hidden="true">
                {L('CONTOH', 'SAMPLE')}
              </div>
              <div className="qr" role="img" aria-label={L('Kode contoh, bukan kode pembayaran', 'Sample code, not a payment code')} dangerouslySetInnerHTML={{ __html: svg }} />
            </div>
            <div style={{ fontSize: 28, fontWeight: 800, textAlign: 'center' }}>{rp(step.amount)}</div>
            <div className="small muted" style={{ textAlign: 'center' }}>
              {L('Ref', 'Ref')} <span className="mono">{step.ref}</span> · {L('berlaku', 'valid for')} {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
            </div>
            <div className="banner warn small">
              {L(
                'Ini kode contoh, bukan QRIS sungguhan: aplikasi bank tidak bisa membayarnya. Di pilot, Anda memindai QRIS bank kota di sini, lalu bank mengisi kanal prabayar Anda.',
                'This is a sample code, not a real QRIS: a banking app cannot pay it. In a pilot you would scan the city bank’s QRIS here, and the bank would fund your prepaid channel.',
              )}
            </div>
            <button className="btn primary big" disabled={left === 0} onClick={() => void confirm(step.amount)}>
              {left === 0 ? L('Kode kedaluwarsa', 'Code expired') : L('Simulasikan bank menerima pembayaran', 'Simulate the bank receiving it')}
            </button>
            <button className="btn ghost" onClick={() => setStep({ k: 'amount' })}>
              {L('Ganti jumlah', 'Change amount')}
            </button>
          </>
        )}

        {step.k === 'busy' && (
          <div className="row" role="status">
            <span className="spinner" /> {L('Menunggu konfirmasi bank (simulasi)…', 'Waiting for the bank to confirm (simulated)…')}
          </div>
        )}

        {step.k === 'done' && (
          <>
            <div className="banner ok">
              {L('Pembayaran diterima bank (simulasi).', 'The bank received the payment (simulated).')} {rp(step.amount)} · #{step.id}
            </div>
            <ol className="small topup-steps">
              <li>{L('Anda membayar bank kota lewat QRIS dari aplikasi bank atau dompet digital apa pun.', 'You pay the city bank by QRIS from any banking or e-wallet app.')}</li>
              <li>{L('Bank mengisi jumlah yang sama dalam tIDR ke kanal Fiber prabayar Anda ke hub.', 'The bank funds the same amount of tIDR into your prepaid Fiber channel to the hub.')}</li>
              <li>{L('Setiap parkir berikutnya dibayar dari kanal itu dan terbagi dalam satu pembayaran.', 'Every parking payment after that comes out of that channel and splits inside one payment.')}</li>
            </ol>
            <div className="small muted">
              {L(
                'Langkah 1 dan 2 masih disimulasikan, jadi saldo Anda di layar tidak berubah. Permintaan ini tercatat di daftar operator dan buku audit Pemkot.',
                'Steps 1 and 2 are mocked, so your balance on screen does not change. This request is recorded on the operator page and in the city’s audit ledger.',
              )}
            </div>
          </>
        )}

        {step.k === 'error' && <div className="banner bad small">{step.message}</div>}

        <button className="btn ghost" onClick={onClose} autoFocus>
          {L('Tutup · Close', 'Close · Tutup')}
        </button>
      </div>
    </div>
  );
}
