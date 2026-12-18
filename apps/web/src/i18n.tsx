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
  showQr: { id: 'Tunjukkan QR saya', en: 'Show my QR' },
  justPaid: { id: 'LUNAS', en: 'PAID' },
  matchCode: { id: 'Kode cocok', en: 'Match code' },
  matchHint: { id: 'Kode yang sama tampil di HP pengendara.', en: 'The same code shows on the motorist’s phone.' },
  sound: { id: 'Bunyi saat lunas', en: 'Sound when paid' },
  yourMoney: { id: 'Uang Anda', en: 'Your money' },
  earnedToday: { id: 'Masuk hari ini', en: 'Earned today' },
  canCashOut: { id: 'Bisa ditarik sekarang', en: 'Can cash out now' },
  onYourNode: { id: 'Tersimpan di node Anda', en: 'Kept on your node' },
  whyWait: {
    id: 'Penarikan berjalan lewat Pemkot dan korlap, jadi hanya bisa sebanyak yang bisa mereka teruskan. Ruang itu bertambah setiap ada pembayaran parkir.',
    en: 'A cash-out goes back through the city and the supervisor, so it can only move what they can pass on. That room grows with every parking payment.',
  },
  vehicles: { id: 'kendaraan', en: 'vehicles' },
  getTicket: { id: 'Ambil karcis', en: 'Get ticket' },
  history: { id: 'Riwayat', en: 'History' },
  back: { id: 'Kembali', en: 'Back' },
  prepaid: { id: 'Saldo tIDR prabayar di kanal Fiber satu arah Anda', en: 'Prepaid tIDR balance in your one-way Fiber channel' },
  topUp: { id: 'Isi saldo', en: 'Top up' },
  topUpNote: {
    id: 'Isi saldo masih tiruan di versi ini: dompet demo sudah diisi tIDR di testnet. Nanti bank kota mengisi kanal prabayar dari QRIS atau langganan pajak kendaraan.',
    en: 'Top-up is mocked in this build: demo wallets are pre-funded with tIDR on testnet. In production the city bank would fund the prepaid channel from QRIS or the vehicle-tax subscription.',
  },
  holdsShare: { id: 'Jukir memegang bagiannya beberapa detik setelah Anda bayar. Tidak ada yang menahannya.', en: 'The attendant holds his share seconds after you pay. Nobody holds it for him.' },
  expiresIn: { id: 'Karcis berlaku', en: 'Ticket valid for' },
  ticketExpired: { id: 'Karcis kedaluwarsa. Tidak ada yang ditagih. Ambil karcis baru.', en: 'This ticket expired. Nothing was charged. Get a new one.' },
  lowBalance: { id: 'Saldo Anda kurang untuk tarif ini. Tidak ada yang ditagih. Isi saldo dulu.', en: 'Your balance is too low for this tariff. Nothing was charged. Top up first.' },
  noSignalPay: { id: 'Tidak ada sinyal. Tidak ada yang ditagih. Coba lagi saat tersambung.', en: 'No connection. Nothing was charged. Try again when you are back online.' },
  unknownPoint: { id: 'Titik parkir ini tidak dikenal. Pilih titik dari daftar.', en: 'This parking point is not known. Pick one from the list.' },
  cameraHint: { id: 'Di iPhone: buka aplikasi Kamera dan arahkan ke QR rompi; tautannya membuka dompet ini.', en: 'On iPhone: open the Camera app and point it at the vest QR; the link opens this wallet.' },
  showAttendant: { id: 'Tunjukkan kode ini ke jukir. Kode yang sama tampil di HP-nya.', en: 'Show this code to the attendant. The same code shows on his phone.' },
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
