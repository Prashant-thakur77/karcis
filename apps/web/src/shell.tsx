/** Site shell: header, full-screen menu, live stub rail, stamp-letter footer, smooth scroll, page transitions. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import gsap from 'gsap';
import Lenis from 'lenis';
import { useEvents, useLive, useStaleSince, type Receipt } from './api';
import { useT } from './i18n';
import { Perf, Stamp } from './art';

export const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const NAV = [
  { to: '/how', label: 'How it works', id: 'Cara kerja', note: 'The route, the fee maths, the regulation', noteId: 'Rute, hitungan biaya, aturannya' },
  { to: '/stage', label: 'Live demo', id: 'Demo langsung', note: 'Four phones, one real payment', noteId: 'Empat ponsel, satu pembayaran nyata' },
  { to: '/receipts', label: 'Receipts', id: 'Struk', note: 'Every payment, hop by hop', noteId: 'Setiap pembayaran, lompatan demi lompatan' },
  { to: '/proof', label: 'Measured', id: 'Terukur', note: 'Every number, from the test runs', noteId: 'Setiap angka, dari uji coba' },
  { to: '/check', label: 'Check it live', id: 'Cek langsung', note: 'Every main claim, re-tested right now', noteId: 'Setiap klaim utama, diuji ulang sekarang' },
  { to: '/about', label: 'Why Surabaya', id: 'Kenapa Surabaya', note: 'The attendants, the rules, what is mocked', noteId: 'Para jukir, aturannya, apa yang disimulasikan' },
];
const APPS = [
  { to: '/pay', label: 'Motorist wallet', id: 'Dompet pengendara' },
  { to: '/attendant/attendant-a', label: 'Attendant', id: 'Jukir' },
  { to: '/supervisor', label: 'Supervisor', id: 'Korlap' },
  { to: '/city', label: 'City console', id: 'Konsol Pemkot' },
  { to: '/operator', label: 'Operator', id: 'Operator' },
  { to: '/network', label: 'Network map', id: 'Peta jaringan' },
  { to: '/impact', label: 'Impact calculator', id: 'Kalkulator dampak' },
  { to: '/agents', label: 'Agents', id: 'Agen' },
  { to: '/verify', label: 'Check a statement', id: 'Cek laporan' },
  { to: '/uses', label: 'Split any fee', id: 'Bagi biaya apa pun' },
  { to: '/developers', label: 'Developers', id: 'Pengembang' },
  { to: '/vest', label: 'Vest QR', id: 'QR rompi' },
];

/** The logo: a ticket with notched sides holding a K, then the wordmark. */
export function Mark({ size = 34 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 30" width={size} height={(size * 30) / 40} aria-hidden="true" className="mark">
      <path d="M2 2 H38 V11 A4 4 0 0 0 38 19 V28 H2 V19 A4 4 0 0 0 2 11 Z" fill="var(--vest)" stroke="var(--ink)" strokeWidth="2" />
      <path d="M27 4 V26" stroke="var(--ink)" strokeWidth="1.6" strokeDasharray="2 2.4" />
      <path d="M9 8 V22 M9 15 L17 8 M11.5 13 L18 22" stroke="var(--ink)" strokeWidth="3" fill="none" strokeLinecap="square" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="logo">
      <Mark />
      <span className="logo-word">Karcis</span>
    </span>
  );
}

function useSmoothScroll() {
  const loc = useLocation();
  const lenis = useRef<Lenis | null>(null);
  useEffect(() => {
    if (reduced() || window.matchMedia('(pointer: coarse)').matches) return;
    const l = new Lenis({ lerp: 0.14, smoothWheel: true });
    lenis.current = l;
    const raf = (t: number) => l.raf(t * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(raf);
      l.destroy();
      lenis.current = null;
    };
  }, []);
  useEffect(() => {
    if (loc.hash) return;
    if (lenis.current) lenis.current.scrollTo(0, { immediate: true });
    else window.scrollTo(0, 0);
  }, [loc.pathname, loc.hash]);
}

function useHeaderHide() {
  const [hidden, setHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY;
      setScrolled(y > 20);
      if (y > 240 && y > last + 2) setHidden(true);
      else if (y < last - 2) setHidden(false);
      last = y;
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return { hidden, scrolled };
}

function Menu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const id = useT().lang === 'id';
  const ref = useRef<HTMLDivElement>(null);
  const loc = useLocation();
  useEffect(() => {
    if (open) onClose();
    // close on navigation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loc.pathname]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open) {
      document.documentElement.classList.add('menu-open');
      const links = el.querySelectorAll('.menu-big a');
      if (!reduced()) {
        gsap.fromTo(el, { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: 0.55, ease: 'expo.out' });
        gsap.fromTo(links, { yPercent: 110 }, { yPercent: 0, duration: 0.6, ease: 'expo.out', stagger: 0.05, delay: 0.08 });
      }
      (el.querySelector('a') as HTMLElement | null)?.focus();
      const key = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          onClose();
          (document.querySelector('.menu-btn') as HTMLElement | null)?.focus();
        }
        if (e.key === 'Tab') {
          const f = [...el.querySelectorAll<HTMLElement>('a,button')];
          const i = f.indexOf(document.activeElement as HTMLElement);
          if (e.shiftKey && i <= 0) {
            e.preventDefault();
            f[f.length - 1]?.focus();
          } else if (!e.shiftKey && i === f.length - 1) {
            e.preventDefault();
            f[0]?.focus();
          }
        }
      };
      window.addEventListener('keydown', key);
      return () => {
        window.removeEventListener('keydown', key);
        document.documentElement.classList.remove('menu-open');
      };
    }
  }, [open, onClose]);
  return (
    <div ref={ref} className={`menu ${open ? 'open' : ''}`} role="dialog" aria-modal="true" aria-label="Menu" hidden={!open}>
      <div className="menu-inner">
        <ol className="menu-big">
          {[{ to: '/', label: 'Home', id: 'Beranda', note: 'The whole story on one page', noteId: 'Seluruh cerita dalam satu halaman' }, ...NAV].map((n, i) => (
            <li key={n.to}>
              <span className="menu-mask">
                <Link to={n.to} viewTransition>
                  <span className="menu-no">{String(i).padStart(2, '0')}</span>
                  {id ? n.id : n.label}
                </Link>
              </span>
              <span className="menu-note">{id ? n.noteId : n.note}</span>
            </li>
          ))}
        </ol>
        <div className="menu-apps">
          <div className="menu-label">{id ? 'Aplikasi kerja (layar tenang)' : 'The working app (calm screens)'}</div>
          {APPS.map((a) => (
            <Link key={a.to} to={a.to} viewTransition>
              {id ? a.id : a.label}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Fixed stub on the right edge: the live payment serial, like the stub of a ticket pad. */
function Rail() {
  const { data, reload } = useLive<{ count?: number; receipts: Receipt[] }>('/receipts?limit=1', 30_000);
  const [bump, setBump] = useState(0);
  useEvents((e) => {
    if (e.type === 'payment') {
      reload();
      setBump((b) => b + 1);
    }
  });
  const n = data?.count ?? 0;
  return (
    <Link to="/receipts" className="rail" viewTransition>
      <span className="rail-text">
        <b key={bump} className="rail-no">
          No. {String(n).padStart(7, '0')}
        </b>
        <span>paid on CKB testnet · live</span>
        <span className="sr-only">: open the receipts</span>
      </span>
    </Link>
  );
}

function Header() {
  const [open, setOpen] = useState(false);
  const { hidden, scrolled } = useHeaderHide();
  const { lang, setLang } = useT();
  return (
    <>
      <header className={`site-head ${hidden && !open ? 'away' : ''} ${scrolled ? 'scrolled' : ''} ${open ? 'menu-on' : ''}`}>
        <Link to="/" className="head-logo" aria-label="KARCIS home" viewTransition>
          <Logo />
        </Link>
        <nav className="head-nav" aria-label="Main">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} viewTransition>
              <span className="roll" data-text={lang === 'id' ? n.id : n.label}>
                {lang === 'id' ? n.id : n.label}
              </span>
            </NavLink>
          ))}
        </nav>
        <div className="head-right">
          <div className="lang" role="group" aria-label="Language">
            <button className={lang === 'id' ? 'on' : ''} onClick={() => setLang('id')} aria-pressed={lang === 'id'}>
              ID
            </button>
            <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')} aria-pressed={lang === 'en'}>
              EN
            </button>
          </div>
          <button className="menu-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <span className="menu-btn-lines" aria-hidden="true" />
            {open ? (lang === 'id' ? 'Tutup' : 'Close') : 'Menu'}
          </button>
        </div>
      </header>
      <Menu open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** Footer: the wordmark's letters drop in like rubber stamps and settle; pointer nudges them. */
function Footer() {
  const id = useT().lang === 'id';
  const ref = useRef<HTMLDivElement>(null);
  const { data: rc } = useLive<{ count?: number }>('/receipts?limit=1', 60_000);
  const paid = rc?.count ?? 0;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const letters = [...el.querySelectorAll<HTMLElement>('.foot-word span')];
    const rots = [-7, 4, -3, 8, -5, 3];
    if (reduced()) {
      letters.forEach((l, i) => gsap.set(l, { rotation: rots[i] }));
      return;
    }
    gsap.set(letters, { yPercent: -160, rotation: (i) => rots[i]! * 3, opacity: 0 });
    let done = false;
    const io = new IntersectionObserver(
      (es) => {
        if (done || !es.some((e) => e.isIntersecting)) return;
        done = true;
        letters.forEach((l, i) => {
          const tl = gsap.timeline({ delay: i * 0.11 });
          tl.to(l, { opacity: 1, duration: 0.01 })
            .to(l, { yPercent: 0, rotation: rots[i], duration: 0.42, ease: 'power4.in' })
            .to(l, { scaleY: 0.92, scaleX: 1.04, duration: 0.07, transformOrigin: '50% 100%', ease: 'power1.out' })
            .to(l, { scaleY: 1, scaleX: 1, duration: 0.35, ease: 'back.out(3)' });
        });
        const st = el.querySelector('.foot-lunas');
        if (st) gsap.fromTo(st, { scale: 2.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.32, ease: 'power4.in', delay: letters.length * 0.11 + 0.5 });
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    const move = (e: PointerEvent) => {
      letters.forEach((l, i) => {
        const r = l.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const d = Math.hypot(dx, dy);
        if (d < r.width * 1.1) gsap.to(l, { rotation: rots[i]! - dx / 18, y: -Math.max(0, 40 - d / 6), duration: 0.35, ease: 'power3.out' });
        else gsap.to(l, { rotation: rots[i], y: 0, duration: 0.6, ease: 'back.out(2)' });
      });
    };
    el.addEventListener('pointermove', move);
    return () => {
      io.disconnect();
      el.removeEventListener('pointermove', move);
    };
  }, []);
  return (
    <footer className="site-foot" ref={ref}>
      <div className="foot-top">
        <p className="foot-tag">{id ? 'Bayar jukirnya, bukan celahnya.' : 'Pay the jukir, not the gap.'}</p>
        <div className="foot-cols">
          <div>
            <div className="foot-label">{id ? 'Cerita' : 'Story'}</div>
            <Link to="/">{id ? 'Beranda' : 'Home'}</Link>
            {NAV.map((n) => (
              <Link key={n.to} to={n.to} viewTransition>
                {id ? n.id : n.label}
              </Link>
            ))}
          </div>
          <div>
            <div className="foot-label">{id ? 'Aplikasi' : 'App'}</div>
            {APPS.map((a) => (
              <Link key={a.to} to={a.to} viewTransition>
                {id ? a.id : a.label}
              </Link>
            ))}
          </div>
          <div>
            <div className="foot-label">{id ? 'Tercatat' : 'On the record'}</div>
            <span>Fiber Network fnn v0.10.1</span>
            <span>CKB testnet (Pudge)</span>
            <span>{id ? 'tIDR adalah token uji, bukan rupiah' : 'tIDR is a test token, not rupiah'}</span>
            <span>{id ? 'Isi saldo dan transfer bank disimulasikan' : 'Top-up and bank transfer are mocked'}</span>
            <LiveCheck />
          </div>
        </div>
      </div>
      <div className="foot-stub">
        <Perf className="foot-perf" color="var(--paper)" />
        <div className="foot-stub-row">
          <span>KARCIS PARKIR · KOTA SURABAYA</span>
          <span className="foot-serial">No. {String(paid).padStart(7, '0')}</span>
        </div>
        <div className="foot-word" role="img" aria-label="KARCIS">
          {'KARCIS'.split('').map((c, i) => (
            <span key={i} aria-hidden="true">
              {c}
            </span>
          ))}
        </div>
        <div className="foot-stub-row">
          <span>{paid.toLocaleString('id-ID')} {id ? 'pembayaran dibagi di CKB testnet sejauh ini' : 'payments split on CKB testnet so far'}</span>
          <span>SOBEK DI SINI · TEAR HERE</span>
        </div>
        <Stamp className="foot-lunas" color="var(--red)" rotate={-9} sub="paid · dibayar">
          Lunas
        </Stamp>
      </div>
      <div className="foot-base">
        <span>Surabaya street parking · one payment, three hands</span>
        <span>Every number on this site comes from measure/results.json</span>
      </div>
    </footer>
  );
}

export function Shell({ children, app }: { children: ReactNode; app: boolean }) {
  useSmoothScroll();
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header />
      <OfflineBanner />
      {!app && <Rail />}
      <main id="main" className={app ? 'app-main' : 'story-main'}>
        {children}
      </main>
      {app ? <AppFooter /> : <Footer />}
    </>
  );
}

/** A strip that says when the phone has lost its connection, and when it is back. */
function OfflineBanner() {
  const { t } = useT();
  const [state, setState] = useState<'online' | 'offline' | 'back'>(() => (typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = () => setState('offline');
    const on = () => {
      setState('back');
      timer = setTimeout(() => setState('online'), 3000);
    };
    window.addEventListener('offline', off);
    window.addEventListener('online', on);
    return () => {
      window.removeEventListener('offline', off);
      window.removeEventListener('online', on);
      clearTimeout(timer);
    };
  }, []);
  const staleAt = useStaleSince();
  const at = staleAt ? new Date(staleAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : null;
  if (state === 'online' && !at) return null;
  if (state === 'back') return <div className="net-banner back" role="status">{t('backOnline')}</div>;
  return (
    <div className="net-banner offline" role="status">
      {state === 'offline' ? t('offlineBanner') : t('noSignal')}
      {at && ` ${t('staleAt')} ${at}.`}
    </div>
  );
}

/** One live line: how many of the self-check's claims hold right now, linking to /check. */
let liveCheckCache: { at: number; data: { passed: number; total: number } } | null = null;
function LiveCheck({ className }: { className?: string }) {
  const id = useT().lang === 'id';
  const [data, setData] = useState(liveCheckCache?.data ?? null);
  useEffect(() => {
    let alive = true;
    const load = () => {
      if (liveCheckCache && Date.now() - liveCheckCache.at < 60_000) return setData(liveCheckCache.data);
      fetch('/api/v1/selfcheck')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d || !alive) return;
          liveCheckCache = { at: Date.now(), data: { passed: d.passed, total: d.total } };
          setData(liveCheckCache.data);
        })
        .catch(() => {});
    };
    load();
    const t = setInterval(load, 120_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  const all = data && data.passed === data.total;
  return (
    <Link to="/check" className={`live-check ${className ?? ''}`} viewTransition>
      <span className={`live-dot ${data ? (all ? 'ok' : 'warn') : ''}`} aria-hidden="true" />
      {data
        ? id
          ? `Cek langsung: ${data.passed} dari ${data.total} klaim terbukti`
          : `Live check: ${data.passed} of ${data.total} claims hold`
        : id
          ? 'Cek langsung'
          : 'Live check'}
    </Link>
  );
}

/** App screens are for work: one quiet line instead of the story footer. */
function AppFooter() {
  const id = useT().lang === 'id';
  return (
    <footer className="app-foot">
      <Link to="/" viewTransition>
        KARCIS
      </Link>
      <span>
        {id
          ? 'Fiber Network fnn v0.10.1 di CKB testnet · tIDR adalah token uji · isi saldo dan transfer bank disimulasikan'
          : 'Fiber Network fnn v0.10.1 on CKB testnet · tIDR is a test token · top-up and bank transfer are mocked'}
      </span>
      <LiveCheck />
      <Link to="/proof" viewTransition>
        {id ? 'Terukur' : 'Measured'}
      </Link>
    </footer>
  );
}

/** Masked line reveal for story headings: each child .ln rises from its mask once, on entering the view. */
export function useReveal(dep?: unknown) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || reduced()) return;
    const targets = [...root.querySelectorAll<HTMLElement>('[data-rise]')];
    targets.forEach((t) => {
      const lines = t.querySelectorAll('.ln > span');
      gsap.set(lines.length ? lines : t, lines.length ? { yPercent: 110 } : { y: 40, opacity: 0 });
    });
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (!e.isIntersecting) return;
          io.unobserve(e.target);
          const lines = e.target.querySelectorAll('.ln > span');
          if (lines.length) gsap.to(lines, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.06 });
          else gsap.to(e.target, { y: 0, opacity: 1, duration: 0.7, ease: 'expo.out' });
        }),
      { threshold: 0.15 },
    );
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, [dep]);
  return ref;
}

/** Lines of a heading, each in its own mask. */
export function Lines({ children }: { children: ReactNode[] | ReactNode }) {
  const arr = Array.isArray(children) ? children : [children];
  return (
    <>
      {arr.map((c, i) => (
        <span className="ln" key={i}>
          <span>{c}</span>
        </span>
      ))}
    </>
  );
}
