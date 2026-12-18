import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Route, Routes, Link } from 'react-router-dom';
import './styles.css';
import { LangProvider, useT } from './i18n';
import { Logo } from './components';
import Home from './pages/Home';
import Wallet from './pages/Wallet';
import { AttendantPage, CityPage, OperatorPage, SupervisorPage } from './pages/Roles';
import { HowPage, ReceiptPage, ReceiptsPage, StagePage, VestPage } from './pages/Misc';

function Shell() {
  const { lang, setLang } = useT();
  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">
          <Logo /> KARCIS
        </Link>
        <nav className="topnav">
          <NavLink to="/stage">Stage</NavLink>
          <NavLink to="/pay">Motorist</NavLink>
          <NavLink to="/attendant/attendant-a">Attendant</NavLink>
          <NavLink to="/supervisor">Supervisor</NavLink>
          <NavLink to="/city">City</NavLink>
          <NavLink to="/operator">Operator</NavLink>
          <NavLink to="/receipts">Receipts</NavLink>
          <NavLink to="/how">How it works</NavLink>
        </nav>
        <span className="net-pill">CKB testnet · fnn v0.10.1</span>
        <div className="lang" role="group" aria-label="Language">
          <button className={lang === 'id' ? 'on' : ''} onClick={() => setLang('id')}>
            ID
          </button>
          <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>
            EN
          </button>
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/stage" element={<StagePage />} />
          <Route path="/pay" element={<Wallet />} />
          <Route path="/attendant/:id" element={<AttendantPage />} />
          <Route path="/supervisor" element={<SupervisorPage />} />
          <Route path="/city" element={<CityPage />} />
          <Route path="/operator" element={<OperatorPage />} />
          <Route path="/receipts" element={<ReceiptsPage />} />
          <Route path="/receipts/:hash" element={<ReceiptPage />} />
          <Route path="/vest/:id" element={<VestPage />} />
          <Route path="/vest" element={<VestPage />} />
          <Route path="/how" element={<HowPage />} />
          <Route path="*" element={<div className="muted">Page not found. <Link to="/">Home</Link></div>} />
        </Routes>
      </main>
      <footer className="site">
        KARCIS · street-parking payments that split themselves · Fiber Network on CKB testnet · tIDR is a test token, not rupiah
      </footer>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangProvider>
      <BrowserRouter>
        <Shell />
      </BrowserRouter>
    </LangProvider>
  </StrictMode>,
);
