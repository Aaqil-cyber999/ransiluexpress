import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { ClickRipple } from './components/ClickRipple';
import { BusLoader } from './components/BusLoader';
import { OfflineBanner } from './components/OfflineBanner';
import HomePage from './pages/HomePage';

const TripBookingPage = lazy(() => import('./pages/TripBookingPage'));
const TicketPage = lazy(() => import('./pages/TicketPage'));
const AuthPage = lazy(() => import('./pages/AuthPage'));
const MyBookingsPage = lazy(() => import('./pages/MyBookingsPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));

function PageLoader() {
  return <BusLoader message="Loading page…" fullScreen />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ClickRipple />
        <OfflineBanner />
        <div className="flex min-h-screen flex-col text-[#2c3e50]">
          <Navbar />
          <main className="flex-1">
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
      </AuthProvider>
    </BrowserRouter>
  );
}
