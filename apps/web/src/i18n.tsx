import { createContext, useContext, useState, type ReactNode } from 'react';

export type Lang = 'id' | 'en';

const STRINGS = {
  tagline: { id: 'Tarif parkir yang membagi dirinya sendiri.', en: 'The parking fee that splits itself.' },
  pay: { id: 'Bayar', en: 'Pay' },
  paying: { id: 'Membayar…', en: 'Paying…' },
  paid: { id: 'Lunas', en: 'Paid' },
  motorbike: { id: 'Motor', en: 'Motorbike' },
  car: { id: 'Mobil', en: 'Car' },
  attendant: { id: 'Jukir', en: 'Attendant' },
  city: { id: 'Pemkot', en: 'City' },
  supervisor: { id: 'Korlap', en: 'Supervisor' },
  balance: { id: 'Saldo parkir', en: 'Parking balance' },
  choosePoint: { id: 'Pilih titik parkir (atau pindai QR rompi)', en: 'Pick a parking point (or scan the vest QR)' },
  scanVest: { id: 'Pindai QR rompi', en: 'Scan vest QR' },
  whereMoneyGoes: { id: 'Ke mana uang Anda pergi', en: 'Where your money goes' },
  splitUpdating: { id: 'Pembagian sedang diperbarui…', en: 'Split updating…' },
  nothingCharged: { id: 'Tidak ada yang ditagih.', en: 'Nothing was charged.' },
  tryAgain: { id: 'Coba lagi', en: 'Try again' },
  arrivedIn: { id: 'Bagian jukir masuk dalam', en: "Attendant's share arrived in" },
  todayEarnings: { id: 'Pendapatan hari ini', en: "Today's earnings" },
  cars: { id: 'kendaraan', en: 'vehicles' },
  cashOut: { id: 'Tarik ke bank', en: 'Cash out to bank' },
  online: { id: 'Node aktif', en: 'Node online' },
  offline: { id: 'Node mati', en: 'Node offline' },
  details: { id: 'Detail teknis', en: 'Technical details' },
  receipt: { id: 'Struk publik', en: 'Public receipt' },
  quotaMet: { id: 'Setoran harian terpenuhi: bagian Pemkot kini 0', en: "Daily deposit covered: the city's share is now 0" },
  newTicket: { id: 'Parkir lagi', en: 'Park again' },
  mocked: { id: 'tiruan', en: 'mocked' },
  heldOnNode: { id: 'Di node Anda', en: 'Held on your node' },
  offlineBanner: {
    id: 'Anda sedang offline. Layar ini tetap bisa dibaca; pembayaran dan saldo menunggu sampai sinyal kembali.',
    en: "You're offline. This screen stays readable; payments and balances wait until the connection is back.",
  },
  staleAt: { id: 'Angka di layar terakhir dibaca pukul', en: 'Figures on screen were last read at' },
  noSignal: { id: 'Server belum menjawab.', en: 'The server is not answering.' },
  backOnline: { id: 'Tersambung lagi.', en: 'Back online.' },
} satisfies Record<string, Record<Lang, string>>;

type Key = keyof typeof STRINGS;

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: (k: Key) => string }>({
  lang: 'id',
  setLang: () => undefined,
  t: (k) => STRINGS[k].id,
});

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem('karcis-lang') as Lang) || 'en');
  const setLang = (l: Lang) => {
    localStorage.setItem('karcis-lang', l);
    setLangState(l);
  };
  return <Ctx.Provider value={{ lang, setLang, t: (k) => STRINGS[k][lang] }}>{children}</Ctx.Provider>;
}

export const useT = () => useContext(Ctx);
