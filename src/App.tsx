import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react';
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider } from './context/LanguageContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { ClickRipple } from './components/ClickRipple';
import { BusLoader } from './components/BusLoader';
import { OfflineBanner } from './components/OfflineBanner';
import { AppSplashLoader } from './components/AppSplashLoader';
import { PwaInstallPrompt } from './components/PwaInstallPrompt';
import { ConfirmProvider } from './components/ConfirmModal';
import { ComingSoonOverlay } from './components/ComingSoonOverlay';
import HomePage from './pages/HomePage';

const TripBookingPage = lazy(() => import('./pages/TripBookingPage'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage'));
const SearchResultsPage = lazy(() => import('./pages/SearchResultsPage'));
const TicketPage = lazy(() => import('./pages/TicketPage'));
const AuthPage = lazy(() => import('./pages/AuthPage'));
const MyBookingsPage = lazy(() => import('./pages/MyBookingsPage'));
const VerifyTicketPage = lazy(() => import('./pages/VerifyTicketPage'));
const PolicyPage = lazy(() => import('./pages/PolicyPage'));
const AdminPage = lazy(() => import('./admin/AdminApp'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
}

function PageLoader() {
  return <BusLoader message="Loading page…" fullScreen />;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class RouteErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Unexpected error while loading page.' };
  }

  componentDidCatch(error: Error) {
    // If a stale chunk failed after a new deploy, reload once automatically
    const msg = error?.message || '';
    if (/Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(msg)) {
      try {
        const key = 'ransilu_chunk_reload_once';
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, '1');
          window.location.reload();
        }
      } catch {
        // ignore storage errors
      }
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-md px-4 py-20 text-center">
          <div className="rounded-3xl liquid-glass p-6 space-y-3">
            <h2 className="font-display text-lg font-extrabold text-[#2c3e50]">Page update available</h2>
            <p className="text-xs font-medium text-[#34495e]">
              {this.state.message || 'Please reload to load the latest version.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-[#2c3e50] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#34495e]"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppShell() {
  const location = useLocation();
  const isHome = location.pathname === '/';
  const isAdmin =
    location.pathname === '/admin' ||
    location.pathname.startsWith('/admin/') ||
    location.pathname === '/conductor' ||
    location.pathname.startsWith('/conductor/');
  const isAuth = location.pathname === '/auth';
  const hideComingSoon = isAdmin || isAuth;

  if (isAdmin) {
    return (
      <RouteErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/admin/*" element={<AdminPage />} />
            <Route path="/conductor/*" element={<AdminPage />} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    );
  }

  const isVerifyOnly = location.pathname.startsWith('/verify/');

  if (isVerifyOnly) {
    return (
      <div className="flex min-h-screen flex-col justify-center text-[#2c3e50]">
        <RouteErrorBoundary>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/verify/:bookingRef" element={<VerifyTicketPage />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col text-[#2c3e50]">
      <Navbar />
      <main className={`flex-1 ${isHome ? '' : 'pt-20 sm:pt-24'}`}>
        <RouteErrorBoundary>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/search" element={<SearchResultsPage />} />
              <Route path="/trips/:tripId" element={<TripBookingPage />} />
              <Route path="/checkout/:bookingId" element={<CheckoutPage />} />
              <Route path="/ticket/:bookingId" element={<TicketPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/my-bookings" element={<MyBookingsPage />} />
              <Route path="/verify/:bookingRef" element={<VerifyTicketPage />} />
              <Route path="/privacy" element={<PolicyPage kind="privacy" />} />
              <Route path="/terms" element={<PolicyPage kind="terms" />} />
              <Route path="/refund-policy" element={<PolicyPage kind="refund" />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
      </main>
      <Footer />
      <ComingSoonOverlay hidden={hideComingSoon} />
    </div>
  );
}

export default function App() {
  return (
    <HashRouter>
      <ScrollToTop />
      <ThemeProvider>
        <LanguageProvider>
        <AuthProvider>
          <ConfirmProvider>
            <AppSplashLoader />
            <ClickRipple />
            <OfflineBanner />
            <PwaInstallPrompt />
            <AppShell />
          </ConfirmProvider>
        </AuthProvider>
        </LanguageProvider>
      </ThemeProvider>
    </HashRouter>
  );
}
