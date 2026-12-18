/** Motorist reports: shapes and the words shown for them, in Indonesian and English. */
export interface Dispute {
  id: number;
  paymentHash: string;
  reason: string;
  note: string | null;
  status: string;
  createdAt: number;
  resolvedAt: number | null;
  resolution: { action: string; legs?: { from: string; amount: number; status: string }[]; bank?: { amount: number } } | null;
  /** The attendant's side, given once while the report is open. */
  attendantReply?: string | null;
  repliedAt?: number | null;
}

export const REASON_LABEL: Record<string, string> = {
  not_recognised: 'Saya tidak mengenali pembayaran ini · I don’t recognise this payment',
  charged_twice: 'Tertagih dua kali · Charged twice',
  wrong_point: 'Titik parkir salah · Wrong parking point',
  attendant_asked_cash: 'Jukir tetap minta tunai · The attendant still asked for cash',
  other: 'Lainnya · Something else',
};

export const DISPUTE_STATUS: Record<string, string> = {
  open: 'Sedang ditinjau Pemkot · With the city for review',
  refunded: 'Dikembalikan · Refunded',
  refunding: 'Sedang dikembalikan · Refunding',
  refund_partial: 'Sebagian dikembalikan, bisa diulang · Partly refunded, can be retried',
  rejected: 'Ditolak · Rejected',
};

