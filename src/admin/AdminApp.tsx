import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { Bus, Eye, EyeOff, ShieldAlert, ShieldCheck, LogOut } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { UserProfile } from '../types/booking';
import { canAccess } from './adminUtils';
import { AdminLayout } from './AdminLayout';
import { btnPrimary } from './adminUi';

const OwnerApp = lazy(() => import('../owner/OwnerApp').then((m) => ({ default: m.OwnerApp })));
const ConductorApp = lazy(() => import('../conductor/ConductorApp').then((m) => ({ default: m.ConductorApp })));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const AdminBuses = lazy(() => import('./pages/AdminBuses').then((m) => ({ default: m.AdminBuses })));
const AdminRoutes = lazy(() => import('./pages/AdminRoutes').then((m) => ({ default: m.AdminRoutes })));
const AdminTrips = lazy(() => import('./pages/AdminTrips').then((m) => ({ default: m.AdminTrips })));
const AdminBookings = lazy(() => import('./pages/AdminBookings').then((m) => ({ default: m.AdminBookings })));
const AdminSeats = lazy(() => import('./pages/AdminSeats').then((m) => ({ default: m.AdminSeats })));
const AdminCustomers = lazy(() => import('./pages/AdminCustomers').then((m) => ({ default: m.AdminCustomers })));
const AdminPayments = lazy(() => import('./pages/AdminPayments').then((m) => ({ default: m.AdminPayments })));
const AdminReports = lazy(() => import('./pages/AdminReports').then((m) => ({ default: m.AdminReports })));
const AdminNotifications = lazy(() => import('./pages/AdminNotifications').then((m) => ({ default: m.AdminNotifications })));
const AdminStaff = lazy(() => import('./pages/AdminStaff').then((m) => ({ default: m.AdminStaff })));
const AdminSettings = lazy(() => import('./pages/AdminSettings').then((m) => ({ default: m.AdminSettings })));

type Phase = 'checking' | 'login' | 'unauth' | 'ready';

function Gate({ profile, perm, children }: { profile: UserProfile; perm: string; children: ReactNode }) {
  if (!canAccess(profile, perm)) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <ShieldAlert className="mx-auto h-8 w-8 text-amber-500" />
        <h2 className="mt-3 text-base font-bold text-slate-900">Access restricted</h2>
        <p className="mt-1 text-xs text-slate-500">
          Your staff role does not include permission for this section. Ask an administrator to update your permissions.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}

function AdminLogin({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (err) {
      setSubmitting(false);
      setError(err.message);
      return;
    }
    await onSignedIn();
    setSubmitting(false);
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#0B1F3A] px-4 py-10">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-[#FBBF24]/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-24 h-[28rem] w-[28rem] rounded-full bg-blue-500/10 blur-3xl" />

      <div className="relative w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FBBF24] text-[#0B1F3A] shadow-lg shadow-amber-500/20">
            <Bus className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-white">Ransilu Express Admin</h1>
          <p className="mt-1 text-xs text-slate-400">Operator console — sign in with your staff or admin account</p>
        </div>

        <form onSubmit={handleSubmit} className="rounded-2xl border border-white/10 bg-white p-6 shadow-2xl sm:p-7">
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Email</label>
              <input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@ransiluexpress.lk"
                className="h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm focus:border-[#0B1F3A] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-200 px-3.5 pr-11 text-sm focus:border-[#0B1F3A] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 active:scale-90"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p>}

            <button type="submit" disabled={submitting} className={`${btnPrimary} h-11 w-full text-sm`}>
              {submitting ? 'Signing in…' : 'Sign in to Admin Console'}
            </button>
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
            <Link to="/" className="font-semibold text-[#0B1F3A] hover:underline">
              ← Back to website
            </Link>
            <span className="flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Secure staff access
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AdminApp() {
  const [phase, setPhase] = useState<Phase>('checking');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);

  const loadSession = useCallback(async (fromLogin = false) => {
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user) {
      setProfile(null);
      setPhase('login');
      return;
    }
    const { data: p, error } = await supabase
      .from('profiles')
      .select('id, full_name, phone, email, role, is_blocked, blocked_reason, permissions')
      .eq('id', user.id)
      .single();

    if (error || !p) {
      setProfile(null);
      setPhase(fromLogin ? 'login' : 'unauth');
      if (fromLogin) {
        await supabase.auth.signOut();
        setLoginError('Unable to load your profile. Please try again.');
      }
      return;
    }
    if (p.role !== 'admin' && p.role !== 'super_admin' && p.role !== 'staff') {
      setProfile(null);
      if (fromLogin) {
        await supabase.auth.signOut();
        setLoginError('This account does not have admin or staff access.');
        setPhase('login');
      } else {
        setPhase('unauth');
      }
      return;
    }
    if (p.is_blocked) {
      await supabase.auth.signOut();
      setProfile(null);
      setLoginError(p.blocked_reason ? `This account has been blocked. Reason: ${p.blocked_reason}` : 'This account has been blocked.');
      setPhase('login');
      return;
    }
    setLoginError(null);
    setProfile(p as unknown as UserProfile);
    setPhase('ready');
  }, []);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      await loadSession();
    };
    init();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT') {
        setProfile(null);
        setPhase('login');
      }
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadSession]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setLoginError(null);
    setPhase('login');
  };

function AdminSkeleton({ fullScreen = false }: { fullScreen?: boolean }) {
  return (
    <div
      className={`${fullScreen ? 'min-h-screen' : 'min-h-[60vh]'} w-full`}
      style={
        fullScreen
          ? { background: 'linear-gradient(160deg, #FFFFFF 0%, #E1E5F2 50%, #BFDBF7 100%)' }
          : undefined
      }
      aria-busy="true"
      aria-label="Loading admin panel"
    >
      {fullScreen && (
        <div className="h-16 w-full bg-gradient-to-r from-[#022B3A] to-[#1F7A8C] px-4 py-3 sm:px-6">
          <div className="mx-auto flex h-full max-w-5xl items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 animate-pulse rounded-2xl bg-[#BFDBF7]/60" />
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 animate-pulse rounded-full bg-white/30" />
                <div className="h-4 w-20 animate-pulse rounded-full bg-white/50" />
              </div>
            </div>
            <div className="h-9 w-24 animate-pulse rounded-full bg-white/70" />
          </div>
        </div>
      )}
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-5 sm:px-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="animate-pulse rounded-2xl border border-[#BFDBF7]/80 bg-white/90 p-4 shadow-2xs"
            >
              <div className="h-9 w-9 rounded-xl bg-[#BFDBF7]/70" />
              <div className="mt-3 h-6 w-24 rounded-full bg-[#E1E5F2]" />
              <div className="mt-2 h-3 w-28 rounded-full bg-[#E1E5F2]/80" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-11 animate-pulse rounded-2xl border border-[#BFDBF7]/80 bg-white/85" />
          ))}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl border border-[#BFDBF7]/80 bg-white/90 p-4">
              <div className="h-4 w-40 rounded-full bg-[#BFDBF7]/60" />
              <div className="mt-2.5 h-3 w-52 rounded-full bg-[#E1E5F2]" />
              <div className="mt-4 h-2 w-full rounded-full bg-[#E1E5F2]" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

  if (phase === 'checking') {
    return <AdminSkeleton fullScreen />;
  }

  if (phase === 'login') {
    return (
      <>
        {loginError && (
          <div className="fixed left-1/2 top-4 z-50 w-[92%] max-w-md -translate-x-1/2 rounded-xl border border-red-400/40 bg-red-950/90 px-4 py-2.5 text-center text-xs font-semibold text-red-100 shadow-xl">
            {loginError}
          </div>
        )}
        <AdminLogin onSignedIn={async () => { await loadSession(true); }} />
      </>
    );
  }

  if (phase === 'unauth' || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-9 w-9 text-amber-500" />
          <h1 className="mt-3 text-lg font-bold text-slate-900">Not an admin or staff account</h1>
          <p className="mt-1.5 text-xs text-slate-500">
            The signed-in account does not have access to the Ransilu Express admin console.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button type="button" onClick={handleSignOut} className={btnPrimary}>
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
            <Link to="/" className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              Back to website
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (profile.role === 'admin') {
    return (
      <Suspense fallback={<AdminSkeleton fullScreen />}>
        <OwnerApp profile={profile} onSignOut={handleSignOut} />
      </Suspense>
    );
  }

  if (
    profile.role === 'staff' &&
    Boolean((profile.permissions as Record<string, unknown> | null)?.conductor)
  ) {
    return (
      <Suspense fallback={<AdminSkeleton fullScreen />}>
        <ConductorApp profile={profile} onSignOut={handleSignOut} />
      </Suspense>
    );
  }

  return (
    <AdminLayout profile={profile} onSignOut={handleSignOut}>
      <Suspense fallback={<AdminSkeleton />}>
        <Routes>
        <Route index element={<Gate profile={profile} perm="dashboard"><AdminDashboard profile={profile} /></Gate>} />
        <Route path="buses" element={<Gate profile={profile} perm="manage_buses"><AdminBuses profile={profile} /></Gate>} />
        <Route path="routes" element={<Gate profile={profile} perm="manage_routes"><AdminRoutes profile={profile} /></Gate>} />
        <Route path="trips" element={<Gate profile={profile} perm="manage_trips"><AdminTrips profile={profile} /></Gate>} />
        <Route path="bookings" element={<Gate profile={profile} perm="manage_bookings"><AdminBookings profile={profile} /></Gate>} />
        <Route path="seats" element={<Gate profile={profile} perm="seat_management"><AdminSeats profile={profile} /></Gate>} />
        <Route path="customers" element={<Gate profile={profile} perm="manage_customers"><AdminCustomers profile={profile} /></Gate>} />
        <Route path="payments" element={<Gate profile={profile} perm="view_payments"><AdminPayments profile={profile} /></Gate>} />
        <Route path="reports" element={<Gate profile={profile} perm="view_reports"><AdminReports profile={profile} /></Gate>} />
        <Route path="notifications" element={<Gate profile={profile} perm="manage_notifications"><AdminNotifications profile={profile} /></Gate>} />
        <Route path="staff" element={<Gate profile={profile} perm="manage_staff"><AdminStaff profile={profile} /></Gate>} />
        <Route path="settings" element={<Gate profile={profile} perm="manage_settings"><AdminSettings profile={profile} /></Gate>} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </Suspense>
    </AdminLayout>
  );
}
