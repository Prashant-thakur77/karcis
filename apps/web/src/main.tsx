import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import './styles.css';
import './story.css';
import { LangProvider } from './i18n';
import { Shell } from './shell';
import Home from './pages/Home';
import Wallet from './pages/Wallet';
import { AttendantPage, CityPage, OperatorPage, SupervisorPage } from './pages/Roles';
import { HowPage, ReceiptPage, ReceiptsPage, StagePage, VestPage } from './pages/Misc';
import { AboutPage, NotFound, ProofPage } from './pages/Story';

const STORY = ['/', '/how', '/proof', '/about'];

function App() {
  const { pathname } = useLocation();
  const story = STORY.includes(pathname);
  return (
    <Shell app={!story}>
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
        <Route path="/receipts" element={<ReceiptsPage />} />
        <Route path="/receipts/:hash" element={<ReceiptPage />} />
        <Route path="/vest/:id" element={<VestPage />} />
        <Route path="/vest" element={<VestPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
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
