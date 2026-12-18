import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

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
  mocked: { id: 'simulasi', en: 'mocked' },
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
    id: 'Isi saldo masih disimulasikan di versi ini: dompet demo sudah diisi tIDR di testnet. Nanti bank kota mengisi kanal prabayar dari QRIS atau langganan pajak kendaraan.',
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
  today: { id: 'Hari ini', en: 'Today' },
  share: { id: 'bagian', en: 'share' },
  cashOutHow: {
    id: 'Mengirim pembayaran Fiber sungguhan dari node Anda kembali ke hub (jukir → Pemkot → korlap → hub, tanpa biaya di setiap langkah balik), yang mengisi ulang kanal untuk besok. Transfer bank sesudahnya masih disimulasikan.',
    en: 'Runs a real Fiber payment from this node back to the hub (attendant → city → supervisor → hub, every reverse hop at fee 0), which refills the channels for tomorrow. The bank transfer that follows is simulated.',
  },
  incomeStatement: { id: 'Laporan pendapatan', en: 'Income statement' },
  incomeWhy: {
    id: 'Setiap baris adalah pembayaran Fiber dengan struk publik, jadi pemberi pinjaman atau koperasi bisa memeriksa catatannya sendiri. Digest berubah jika ada pembayaran ditambah atau dihapus.',
    en: "Every line is a Fiber payment with a public receipt, so a lender or a cooperative can check the record instead of taking the attendant's word for it. The digest changes if a payment is added or removed, and an edited amount fails against its receipt.",
  },
  earned30: { id: 'Pendapatan 30 hari', en: 'Earned in 30 days' },
  payments: { id: 'Pembayaran', en: 'Payments' },
  daysWorked: { id: 'Hari kerja', en: 'Days worked' },
  downloadStatement: { id: 'Unduh laporan (CSV)', en: 'Download the statement (CSV)' },
  howLenderChecks: { id: 'Cara pemberi pinjaman memeriksa', en: 'How a lender checks it' },
  cityDeposit: { id: 'Setoran Pemkot hari ini', en: 'City deposit today' },
  backOnline: { id: 'Tersambung lagi.', en: 'Back online.' },
  whyWait2: {
    id: 'Sisanya tetap di node Anda; tidak ada orang lain yang bisa memindahkannya. Operator juga bisa mengisi ulang ruang itu.',
    en: 'The rest stays on your node, where nobody else can move it. The operator can also refill that room.',
  },
  refunded: { id: 'dikembalikan', en: 'refunded' },
  reported: { id: 'dilaporkan', en: 'reported' },
  refundedToday: { id: 'pembayaran dikembalikan ke pengendara hari ini, tidak dihitung', en: 'payments refunded to the motorist today, not counted' },
  codeHint: { id: 'Kode tebal sama dengan yang tampil di HP pengendara.', en: "The code in bold is the same one the motorist's phone shows." },
  reportsTitle: { id: 'Laporan tentang pembayaran Anda', en: 'Reports about your payments' },
  reportsWhy: {
    id: 'Pengendara bisa melaporkan masalah dari struknya. Anda bisa menjawab sekali sebelum Pemkot memutuskan. Jika dikembalikan, bagian Anda dari pembayaran itu kembali ke pengendara.',
    en: "A motorist can report a problem from the receipt. You can answer once before the city decides. If it is refunded, your share of that payment goes back to the motorist.",
  },
  yourAnswer: { id: 'Jawaban Anda', en: 'Your answer' },
  sendAnswer: { id: 'Kirim jawaban', en: 'Send answer' },
  answerPlaceholder: { id: 'Contoh: Saya memberi kembalian tunai, bukan meminta tunai.', en: 'For example: I gave change in cash, I did not ask for cash.' },
  noReports: { id: 'Tidak ada laporan.', en: 'No reports.' },
  supTitle: { id: 'Bagian korlap, dibayar dalam pembayaran yang sama', en: 'Supervisor share, paid in the same payment' },
  supHeld: {
    id: 'bisa dikirim balik ke bank sekarang: saldo korlap di kanalnya ke hub. Angka ini juga berubah saat uang jukir lewat korlap ke bank, jadi bukan pendapatan.',
    en: "can go back to the bank right now: the supervisor's side of its channel to the hub. It also moves when attendants' cash-outs pass through the supervisor, so it is not the same as earnings.",
  },
  perPoint: { id: 'Per titik', en: 'Per point' },
  point: { id: 'Titik', en: 'Point' },
  lastPaid: { id: 'Terakhir bayar', en: 'Last paid' },
  complaints: { id: 'Laporan', en: 'Reports' },
  noneToday: { id: 'belum ada hari ini', en: 'none today' },
  quiet: { id: 'sepi', en: 'quiet' },
  nodeOffline: { id: 'node mati', en: 'node offline' },
  quietHint: {
    id: 'Titik yang sepi dua jam atau lebih ditandai, supaya korlap bisa mengecek jukir atau QR-nya. Laporan terbuka dari pengendara dihitung per titik.',
    en: 'A point quiet for two hours or more is marked, so the supervisor can check on the attendant or the QR. Open reports from motorists are counted per point.',
  },
  live: { id: 'Langsung', en: 'Live' },
  language: { id: 'Bahasa', en: 'Language' },
} satisfies Record<string, Record<Lang, string>>;

type Key = keyof typeof STRINGS;

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: (k: Key) => string }>({
  lang: 'id',
  setLang: () => undefined,
  t: (k) => STRINGS[k].id,
});

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(
    // A phone set to Indonesian opens in Indonesian; everyone else starts in English and can switch.
    () => (localStorage.getItem('karcis-lang') as Lang) || (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('id') ? 'id' : 'en'),
  );
  const setLang = (l: Lang) => {
    localStorage.setItem('karcis-lang', l);
    setLangState(l);
  };
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return <Ctx.Provider value={{ lang, setLang, t: (k) => STRINGS[k][lang] }}>{children}</Ctx.Provider>;
}

export const useT = () => useContext(Ctx);

/** Server messages a motorist or attendant may see, in Indonesian. Anything not listed is shown as sent. */
const SERVER_ID: [RegExp, string][] = [
  [/^The split was just updated/, 'Pembagian baru saja diperbarui. Tidak ada yang ditagih. Coba lagi.'],
  [/^A channel on the route needs refilling/, 'Salah satu kanal di rute perlu diisi ulang. Tidak ada yang ditagih.'],
  [/^This ticket expired/, 'Karcis ini kedaluwarsa. Tidak ada yang ditagih. Pindai lagi.'],
  [/^The attendant's node is not reachable/, 'Node jukir tidak bisa dihubungi. Tidak ada yang ditagih.'],
  [/^The payment did not go through/, 'Pembayaran tidak berhasil. Tidak ada yang ditagih.'],
  [/^The nodes between you and the hub can pass on at most (Rp[\d.]+)/, 'Node antara Anda dan hub saat ini hanya bisa meneruskan paling banyak $1. Tarik sebanyak itu dulu; ruangnya bertambah setiap ada pembayaran parkir.'],
  [/^receipt not found/, 'Struk tidak ditemukan.'],
  [/^Your prepaid balance is too low/, 'Saldo prabayar Anda kurang untuk tarif ini. Tidak ada yang ditagih. Isi saldo dulu.'],
  [/^The city's channel to this attendant is full/, 'Kanal Pemkot ke jukir ini sedang penuh. Tidak ada yang ditagih. Pemkot mengisinya ulang, atau jukir menarik uangnya.'],
  [/^The return route can pass back only (Rp[\d.]+)/, 'Rute balik saat ini hanya bisa meneruskan $1. Tidak ada yang dikirim dan laporan tetap seperti semula.'],
  [/^A refund payment for this report is still in flight/, 'Pembayaran pengembalian untuk laporan ini masih berjalan. Tunggu sebentar lalu coba lagi; tidak ada yang dikirim dua kali.'],
  [/^This report is about another attendant/, 'Laporan ini tentang jukir lain.'],
  [/^The city has already decided this report/, 'Pemkot sudah memutuskan laporan ini.'],
  [/^You have already answered this report/, 'Anda sudah menjawab laporan ini.'],
];
export function useServerText() {
  const { lang } = useT();
  return (msg: string) => {
    if (lang !== 'id') return msg;
    for (const [re, id] of SERVER_ID) {
      const m = msg.match(re);
      if (m) return id.replace('$1', m[1] ?? '');
    }
    return msg;
  };
}
