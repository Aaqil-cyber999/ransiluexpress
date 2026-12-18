import { lazy, Suspense } from 'react';
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { ClickRipple } from './components/ClickRipple';
import { BusLoader } from './components/BusLoader';
import { OfflineBanner } from './components/OfflineBanner';
import { AppSplashLoader } from './components/AppSplashLoader';
import { PwaInstallPrompt } from './components/PwaInstallPrompt';
import HomePage from './pages/HomePage';

const TripBookingPage = lazy(() => import('./pages/TripBookingPage'));
const TicketPage = lazy(() => import('./pages/TicketPage'));
const AuthPage = lazy(() => import('./pages/AuthPage'));
const MyBookingsPage = lazy(() => import('./pages/MyBookingsPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));

function PageLoader() {
  return <BusLoader message="Loading page…" fullScreen />;
}

function AppShell() {
  const location = useLocation();
  const isHome = location.pathname === '/';

  return (
    <div className="flex min-h-screen flex-col text-[#2c3e50]">
      <Navbar />
      <main className={`flex-1 ${isHome ? '' : 'pt-20 sm:pt-24'}`}>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/trips/:tripId" element={<TripBookingPage />} />
            <Route path="/ticket/:bookingId" element={<TicketPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/my-bookings" element={<MyBookingsPage />} />
            <Route path="/admin" element={<AdminPage />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <HashRouter>
      <ThemeProvider>
        <AuthProvider>
          <AppSplashLoader />
          <ClickRipple />
          <OfflineBanner />
          <PwaInstallPrompt />
          <AppShell />
        </AuthProvider>
      </ThemeProvider>
    </HashRouter>
  );
}
