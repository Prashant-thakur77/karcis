/** KARCIS art kit: a two-ink parking ticket, rubber stamps, perforation, semanggi clover. Drawn in code. */
import type { CSSProperties, ReactNode } from 'react';
import { rp } from './api';

export const fmtRp = (n: number) => `Rp${n.toLocaleString('id-ID')}`;

/** A perforated rule, like the tear line on a ticket pad. */
export function Perf({ color = 'currentColor', className, style }: { color?: string; className?: string; style?: CSSProperties }) {
  return (
    <div
      aria-hidden="true"
      className={className}
      style={{
        height: 10,
        backgroundImage: `radial-gradient(circle at 5px 5px, ${color} 2.4px, transparent 2.9px)`,
        backgroundSize: '12px 10px',
        ...style,
      }}
    />
  );
}

/** Rubber stamp: a rotated frame of one ink with uneven density. */
export function Stamp({
  children,
  sub,
  color,
  rotate = -6,
  className,
  style,
}: {
  children: ReactNode;
  sub?: ReactNode;
  color: string;
  rotate?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={`stamp ${className ?? ''}`} style={{ color, transform: `rotate(${rotate}deg)`, ...style }}>
      <div className="stamp-main">{children}</div>
      {sub && <div className="stamp-sub">{sub}</div>}
    </div>
  );
}

/** One semanggi (four-leaf water clover), the Surabaya batik motif. */
export function Semanggi({ size = 48, color = 'currentColor', stroke = 2 }: { size?: number; color?: string; stroke?: number }) {
  return (
    <svg viewBox="0 0 60 60" width={size} height={size} aria-hidden="true">
      <g fill="none" stroke={color} strokeWidth={stroke} strokeLinejoin="round">
        {[0, 90, 180, 270].map((r) => (
          <path key={r} transform={`rotate(${r} 30 30)`} d="M30 30 C 21 22, 21 9, 30 7 C 39 9, 39 22, 30 30Z" />
        ))}
        <circle cx="30" cy="30" r="2.2" fill={color} />
        {[45, 135, 225, 315].map((r) => (
          <circle key={r} transform={`rotate(${r} 30 30)`} cx="30" cy="9" r="1.3" fill={color} stroke="none" />
        ))}
      </g>
    </svg>
  );
}

/** A motorbike in one line, the way a sign painter draws it. */
export function Motorbike({ size = 64, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <svg viewBox="0 0 64 40" width={size} height={(size * 40) / 64} aria-hidden="true">
      <g fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="13" cy="29" r="8" />
        <circle cx="51" cy="29" r="8" />
        <path d="M13 29 L24 15 H38 L45 29 M30 15 L34 8 H42 M24 15 L20 8 H14 M38 15 L51 29" />
      </g>
    </svg>
  );
}

export interface TicketProps {
  tariff: number;
  vehicle: 'motorbike' | 'car';
  point: string;
  street: string;
  attendant: string;
  serial: number | string;
  paid?: boolean;
  className?: string;
  stub?: boolean;
}

/** The KARCIS parking ticket: tariff in the biggest type, serial in numbering-machine red, perforated stub. */
export function Ticket({ tariff, vehicle, point, street, attendant, serial, paid, className, stub = true }: TicketProps) {
  return (
    <div className={`kticket ${className ?? ''}`}>
      <div className="kticket-body">
        <div className="kticket-top">
          <span>KARCIS PARKIR</span>
          <span>{point}</span>
        </div>
        <div className="kticket-serial">No. {String(serial).padStart(7, '0')}</div>
        <div className="kticket-tariff">{fmtRp(tariff)}</div>
        <div className="kticket-meta">
          <span>{vehicle === 'car' ? 'MOBIL · CAR' : 'SEPEDA MOTOR · MOTORBIKE'}</span>
          <span>{street.toUpperCase()}</span>
          <span>JUKIR: {attendant.toUpperCase()}</span>
        </div>
        <div className="kticket-net">FIBER NETWORK · CKB TESTNET · tIDR</div>
        {paid && (
          <Stamp color="var(--sup)" rotate={-9} className="kticket-lunas">
            LUNAS
          </Stamp>
        )}
      </div>
      {stub && (
        <>
          <Perf color="var(--paper)" className="kticket-perf" />
          <div className="kticket-stub">
            <span>SOBEK DI SINI · TEAR HERE</span>
            <span>{rp(tariff)}</span>
          </div>
        </>
      )}
    </div>
  );
}
