import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import './styles.css';
import './story.css';
import { LangProvider } from './i18n';
import { Shell } from './shell';
import Home from './pages/Home';
import { AboutPage, NotFound, ProofPage } from './pages/Story';

const Wallet = lazy(() => import('./pages/Wallet'));
const AgentsPage = lazy(() => import('./pages/Agents'));
const VerifyPage = lazy(() => import('./pages/Verify'));
const UsesPage = lazy(() => import('./pages/Uses'));
const DevelopersPage = lazy(() => import('./pages/Developers'));
const CheckPage = lazy(() => import('./pages/Check'));
const NetworkPage = lazy(() => import('./pages/Network'));
const ImpactPage = lazy(() => import('./pages/Impact'));
const roles = () => import('./pages/Roles');
const misc = () => import('./pages/Misc');
const AttendantPage = lazy(() => roles().then((m) => ({ default: m.AttendantPage })));
const CityPage = lazy(() => roles().then((m) => ({ default: m.CityPage })));
const OperatorPage = lazy(() => roles().then((m) => ({ default: m.OperatorPage })));
const SupervisorPage = lazy(() => roles().then((m) => ({ default: m.SupervisorPage })));
const HowPage = lazy(() => misc().then((m) => ({ default: m.HowPage })));
const ReceiptPage = lazy(() => misc().then((m) => ({ default: m.ReceiptPage })));
const ReceiptsPage = lazy(() => misc().then((m) => ({ default: m.ReceiptsPage })));
const StagePage = lazy(() => misc().then((m) => ({ default: m.StagePage })));
const VestPage = lazy(() => misc().then((m) => ({ default: m.VestPage })));

const STORY = ['/', '/how', '/proof', '/about'];

function App() {
  const { pathname } = useLocation();
  const story = STORY.includes(pathname);
  return (
    <Shell app={!story}>
      <Suspense fallback={<div className="loading-page">Loading…</div>}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/how" element={<HowPage />} />
        <Route path="/proof" element={<ProofPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/stage" element={<StagePage />} />
        <Route path="/pay" element={<Wallet />} />
        <Route path="/attendant/:id" element={<AttendantPage />} />
        <Route path="/supervisor" element={<SupervisorPage />} />
        <Route path="/city" element={<CityPage />} />
        <Route path="/operator" element={<OperatorPage />} />
        <Route path="/agents" element={<AgentsPage />} />
        <Route path="/verify" element={<VerifyPage />} />
        <Route path="/uses" element={<UsesPage />} />
        <Route path="/developers" element={<DevelopersPage />} />
        <Route path="/check" element={<CheckPage />} />
        <Route path="/network" element={<NetworkPage />} />
        <Route path="/impact" element={<ImpactPage />} />
        <Route path="/receipts" element={<ReceiptsPage />} />
        <Route path="/receipts/:hash" element={<ReceiptPage />} />
        <Route path="/vest/:id" element={<VestPage />} />
        <Route path="/vest" element={<VestPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
    </Shell>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </LangProvider>
  </StrictMode>,
);
