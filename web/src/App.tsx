import React, { useState } from 'react';
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import Landing from './components/Landing';
import ClaimVerifier from './components/ClaimVerifier';
import Dashboard from './components/Dashboard';
import WalletConnect from './components/WalletConnect';
import RolePortals from './components/RolePortals';
import { claimAPI } from './lib/claim-api';
import { Activity, ArrowRight, Menu, Shield, X } from 'lucide-react';

const App: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [walletAddress, setWalletAddress] = useState<string>(
    () => localStorage.getItem('mediclaim_wallet') || '',
  );
  const [isWalletConnected, setIsWalletConnected] = useState<boolean>(() =>
    Boolean(localStorage.getItem('mediclaim_wallet')),
  );
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const handleWalletConnect = (address: string) => {
    localStorage.setItem('mediclaim_wallet', address);
    claimAPI.setActiveAddress(address);
    setIsWalletConnected(true);
    setWalletAddress(address);
    navigate('/verify');
  };

  const handleWalletDisconnect = () => {
    localStorage.removeItem('mediclaim_wallet');
    claimAPI.disconnect();
    setIsWalletConnected(false);
    setWalletAddress('');
    navigate('/');
  };

  const goToSection = (section: string) => {
    setIsMobileMenuOpen(false);
    if (location.pathname !== '/') {
      navigate('/');
      window.setTimeout(() => document.getElementById(section)?.scrollIntoView({ behavior: 'smooth' }), 80);
      return;
    }
    document.getElementById(section)?.scrollIntoView({ behavior: 'smooth' });
  };

  const goToRoute = (path: string) => {
    setIsMobileMenuOpen(false);
    navigate(path);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <header className="sticky top-0 z-50 h-[68px] border-b border-slate-200 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <button
            onClick={() => navigate('/')}
            className="flex shrink-0 items-center gap-2.5 text-left"
            aria-label="MediClaim ZK home"
          >
            <span className="relative grid h-9 w-9 place-items-center rounded-lg bg-[#0F172A] text-white">
              <Shield className="h-5 w-5" />
              <Activity className="absolute h-2.5 w-2.5 text-teal-300" />
            </span>
            <span className="brand-copy">
              <span className="flex items-center gap-2 text-[15px] font-bold tracking-tight text-[#0F172A]">
                MediClaim ZK{' '}
                <span className="brand-hybrid-pill rounded border border-indigo-200 bg-[#EEF2FF] px-1.5 py-0.5 text-[9px] font-bold tracking-[.12em] text-indigo-700">
                  HYBRID
                </span>
              </span>
              <span className="hidden text-[10px] leading-3 text-[#64748B] sm:block">
                Privacy-preserving cashless care
              </span>
            </span>
          </button>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
            <button
              onClick={() => goToSection('architecture')}
              className="rounded-md px-3 py-2 text-sm font-medium text-[#475569] transition hover:bg-slate-100 hover:text-[#0F172A]"
            >
              Architecture
            </button>
            <button
              onClick={() => goToRoute('/verify')}
              className={`rounded-md px-3 py-2 text-sm font-medium transition ${
                location.pathname === '/verify'
                  ? 'bg-[#F0FDFA] text-[#0D9488]'
                  : 'text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
              }`}
            >
              Submit Claim
            </button>
            <button
              onClick={() => goToRoute('/dashboard')}
              className={`rounded-md px-3 py-2 text-sm font-medium transition ${
                location.pathname === '/dashboard'
                  ? 'bg-[#F0FDFA] text-[#0D9488]'
                  : 'text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
              }`}
            >
              Claims
            </button>
            <button
              onClick={() => goToRoute('/portals')}
              className={`rounded-md px-3 py-2 text-sm font-medium transition ${
                location.pathname === '/portals'
                  ? 'bg-[#F0FDFA] text-[#0D9488]'
                  : 'text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
              }`}
            >
              Role Portals
            </button>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={() => navigate('/wallet')}
              className={`wallet-connect-button flex min-h-10 items-center gap-2 rounded-lg border px-3 py-1.5 text-left transition ${
                isWalletConnected
                  ? 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100'
                  : 'border-[#CBD5E1] bg-white hover:bg-[#F1F5F9]'
              }`}
              aria-label={isWalletConnected ? 'Open connected Lace wallet' : 'Connect Lace wallet'}
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  isWalletConnected ? 'animate-pulse bg-emerald-500' : 'bg-slate-300'
                }`}
              />
              <span className="wallet-status-copy hidden sm:block">
                <span className={`block text-xs font-semibold ${isWalletConnected ? 'text-emerald-900' : 'text-[#0F172A]'}`}>
                  {isWalletConnected ? `${walletAddress.slice(0, 7)}…${walletAddress.slice(-5)}` : 'Connect Lace'}
                </span>
                <span className="wallet-status-network block text-[9px] text-[#64748B]">
                  Cardano Preprod <span className="text-slate-300">•</span> Midnight
                </span>
              </span>
              <span className="wallet-status-mobile text-xs font-semibold sm:hidden">
                {isWalletConnected ? `${walletAddress.slice(0, 5)}…${walletAddress.slice(-3)}` : 'Lace'}
              </span>
            </button>
            <button
              className="grid h-10 w-10 place-items-center rounded-lg border border-[#E2E8F0] text-[#475569] md:hidden"
              onClick={() => setIsMobileMenuOpen((open) => !open)}
              aria-label={isMobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={isMobileMenuOpen}
            >
              {isMobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {isMobileMenuOpen && (
          <div className="border-t border-[#E2E8F0] bg-white px-4 py-3 shadow-sm md:hidden">
            <nav className="mx-auto flex max-w-7xl flex-col" aria-label="Mobile navigation">
              <button
                onClick={() => goToSection('architecture')}
                className="flex items-center justify-between rounded-md px-3 py-3 text-left text-sm font-medium text-[#475569] hover:bg-slate-50"
              >
                Architecture <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => goToRoute('/verify')}
                className="flex items-center justify-between rounded-md px-3 py-3 text-left text-sm font-medium text-[#475569] hover:bg-slate-50"
              >
                Submit Claim <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => goToRoute('/dashboard')}
                className="flex items-center justify-between rounded-md px-3 py-3 text-left text-sm font-medium text-[#475569] hover:bg-slate-50"
              >
                Claims Dashboard <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => goToRoute('/portals')}
                className="flex items-center justify-between rounded-md px-3 py-3 text-left text-sm font-medium text-[#475569] hover:bg-slate-50"
              >
                Role Portals <ArrowRight className="h-4 w-4" />
              </button>
            </nav>
          </div>
        )}
      </header>

      <main>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route
            path="/verify"
            element={
              isWalletConnected ? (
                <ClaimVerifier walletAddress={walletAddress} />
              ) : (
                <WalletConnect onConnect={handleWalletConnect} />
              )
            }
          />
          <Route
            path="/dashboard"
            element={
              isWalletConnected ? (
                <Dashboard walletAddress={walletAddress} />
              ) : (
                <WalletConnect onConnect={handleWalletConnect} />
              )
            }
          />
          <Route path="/portals" element={<RolePortals />} />
          <Route
            path="/wallet"
            element={
              <WalletConnect
                onConnect={handleWalletConnect}
                onDisconnect={handleWalletDisconnect}
                isConnected={isWalletConnected}
                walletAddress={walletAddress}
              />
            }
          />
        </Routes>
      </main>
    </div>
  );
};

export default App;
