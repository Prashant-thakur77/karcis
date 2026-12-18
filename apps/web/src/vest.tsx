/** The QR an attendant wears or shows: it opens the KARCIS wallet at his parking point. */
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { rp, type Point } from './api';

export function VestCard({ point, tariffs }: { point: Point; tariffs: { motorbike: number; car: number } }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    const url = `${location.origin}/pay?point=${point.id}`;
    QRCode.toString(url, { type: 'svg', margin: 1, width: 260, color: { dark: '#16130f', light: '#ffffff' } }).then(setSvg);
  }, [point.id]);
  return (
    <div className="vest">
      <div style={{ fontWeight: 800, letterSpacing: '0.2em' }}>JUKIR RESMI · KARCIS</div>
      <div style={{ fontSize: 26, fontWeight: 800, margin: '6px 0 14px' }}>{point.attendantName}</div>
      <div className="qr" role="img" aria-label={`QR code for parking point ${point.id}`} dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="mono" style={{ marginTop: 12, fontWeight: 700 }}>
        {point.id} · {point.street}
      </div>
      <div className="small">
        Motor {rp(tariffs.motorbike)} · Mobil {rp(tariffs.car)}
      </div>
    </div>
  );
}

/** Full-screen QR for a phone held up to a motorist. Escape or the button closes it. */
export function QrSheet({ point, tariffs, onClose }: { point: Point; tariffs: { motorbike: number; car: number }; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="qr-sheet" role="dialog" aria-modal="true" aria-label="My parking QR">
      <VestCard point={point} tariffs={tariffs} />
      <p className="small" style={{ maxWidth: 360, textAlign: 'center' }}>
        Minta pengendara memindai dengan kamera HP · Ask the motorist to scan this with their phone camera.
      </p>
      <button className="btn primary" autoFocus onClick={onClose}>
        Tutup · Close
      </button>
    </div>
  );
}
