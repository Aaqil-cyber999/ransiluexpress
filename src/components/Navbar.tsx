import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, Ticket, ShieldCheck, User, LogOut, Phone, Map, Search, HelpCircle, Sun, Moon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useLanguage, type Lang } from '../context/LanguageContext';
import { isSupabaseConfigured } from '../lib/supabase';

const LANG_OPTIONS: Array<{ id: Lang; label: string }> = [
  { id: 'en', label: 'EN' },
  { id: 'si', label: 'සිං' },
  { id: 'ta', label: 'தமி' },
];

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, profile, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { lang, setLang, t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();

  const isActive = (path: string) => location.pathname === path;
  const isAdminOrStaff = profile?.role === 'admin' || profile?.role === 'super_admin' || profile?.role === 'staff';
  const [homeTab, setHomeTab] = useState<'book' | 'departures' | 'help'>('book');

  useEffect(() => {
    if (location.pathname !== '/') return;
    if (location.hash === '#results-section') setHomeTab('departures');
    else if (location.hash === '#help-section') setHomeTab('help');
    else setHomeTab('book');
  }, [location.pathname, location.hash]);

  const scrollToSection = (sectionId: string, tab: 'departures' | 'help') => {
    setMobileOpen(false);
    setHomeTab(tab);
    if (location.pathname !== '/') {
      navigate('/');
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
      return;
    }
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleBookClick = () => {
    setMobileOpen(false);
    setHomeTab('book');
    if (location.pathname === '/') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="fixed inset-x-0 top-0 z-40 px-3 pt-[max(0.625rem,env(safe-area-inset-top))] sm:px-6 sm:pt-[max(0.75rem,env(safe-area-inset-top))] pointer-events-none no-print">
      {!isSupabaseConfigured && (
        <div className="pointer-events-auto mx-auto mb-2 max-w-6xl rounded-xl bg-amber-50 border border-amber-200 px-4 py-1.5 text-center text-xs text-amber-900">
          Environment setup required: add <code className="font-mono font-semibold">VITE_SUPABASE_URL</code> and{' '}
          <code className="font-mono font-semibold">VITE_SUPABASE_ANON_KEY</code> in <code className="font-mono">.env</code>.
        </div>
      )}
      <header className="pointer-events-auto mx-auto max-w-6xl rounded-2xl md:rounded-full bg-white/55 backdrop-blur-2xl border border-white/60 text-[#2c3e50] shadow-[0_8px_28px_rgba(44,62,80,0.14),inset_0_1px_0_rgba(255,255,255,0.75)]">
        <div className="relative grid h-14 grid-cols-[1fr_auto_1fr] items-center content-center gap-2 px-2.5 min-[375px]:px-3.5 md:flex md:h-16 md:justify-between md:gap-3 md:px-5">
        {/* Brand */}
        <Link to="/" className="justify-self-start self-center flex h-full items-center group shrink-0" onClick={() => setMobileOpen(false)}>
          <span className="flex items-center rounded-xl bg-white/95 px-2 min-[375px]:px-2.5 py-1 shadow-sm ring-1 ring-slate-200/70 transition-transform duration-200 group-hover:scale-[1.03]">
            <img
              src={`${import.meta.env.BASE_URL}images/ransilu-logo.webp`}
              alt="Ransilu Express"
              className="h-6 min-[375px]:h-7 sm:h-8 w-auto object-contain"
            />
          </span>
        </Link>

        {/* Mobile-only dead-center brand title */}
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="md:hidden justify-self-center self-center flex h-full items-center justify-center whitespace-nowrap font-display text-[14px] min-[360px]:text-[15px] min-[400px]:text-[16px] font-extrabold leading-none tracking-tight text-[#0F172A]"
        >
          Ransilu Express
        </Link>

        {/* Center Glass Pill Navigation */}
        <nav className="hidden md:flex items-center gap-1 rounded-full bg-[#2c3e50]/10 backdrop-blur-md border border-white/60 p-1">
          <Link
            to="/"
            onClick={handleBookClick}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${
              isActive('/') && homeTab === 'book'
                ? 'bg-[#2c3e50] text-white shadow-xs'
                : 'text-[#2c3e50] hover:bg-white/60'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            <span>{t('nav_book')}</span>
          </Link>
          <button
            type="button"
            onClick={() => scrollToSection('results-section', 'departures')}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${
              isActive('/') && homeTab === 'departures'
                ? 'bg-[#2c3e50] text-white shadow-xs'
                : 'text-[#2c3e50] hover:bg-white/60'
            }`}
          >
            <Map className="h-3.5 w-3.5" />
            <span>{t('nav_departures')}</span>
          </button>
          <Link
            to="/my-bookings"
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${
              isActive('/my-bookings')
                ? 'bg-[#2c3e50] text-white shadow-xs'
                : 'text-[#2c3e50] hover:bg-white/60'
            }`}
          >
            <Ticket className="h-3.5 w-3.5" />
            <span>{t('nav_my_bookings')}</span>
          </Link>
          <button
            type="button"
            onClick={() => scrollToSection('help-section', 'help')}
            className={`hidden lg:flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${
              isActive('/') && homeTab === 'help'
                ? 'bg-[#2c3e50] text-white shadow-xs'
                : 'text-[#2c3e50] hover:bg-white/60'
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span>{t('nav_help')}</span>
          </button>
          {isAdminOrStaff && (
            <Link
              to="/admin"
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${
                isActive('/admin')
                  ? 'bg-[#2c3e50] text-[#FDE68A]'
                  : 'text-[#B45309] hover:bg-white/60'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{t('nav_admin')}</span>
            </Link>
          )}
        </nav>

        {/* Right: Language + Theme Toggle + Hotline + Auth */}
        <div className="hidden md:flex items-center gap-2 shrink-0">
          <div className="flex items-center rounded-full border border-[#2c3e50]/20 bg-white/55 p-0.5">
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLang(opt.id)}
                className={`rounded-full px-2 py-1 text-[10px] font-extrabold transition-all ${
                  lang === opt.id
                    ? 'bg-[#2c3e50] text-white shadow-xs'
                    : 'text-[#2c3e50] hover:bg-white/70'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#2c3e50]/20 bg-white/55 text-[#2c3e50] hover:bg-white/85 transition-all"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 text-[#FDE68A]" /> : <Moon className="h-4 w-4" />}
          </button>

          <a
            href="tel:+94112345678"
            className="hidden lg:inline-flex items-center gap-1.5 rounded-full border border-[#2c3e50]/20 bg-white/55 px-3 py-1.5 text-xs font-bold text-[#2c3e50] hover:bg-white/85 transition-all"
          >
            <Phone className="h-3.5 w-3.5 text-[#2c3e50]" />
            <span>+94 11 234 5678</span>
          </a>

          {user ? (
            <div className="flex items-center gap-2">
              <Link
                to="/my-bookings"
                className="flex items-center gap-2 rounded-full border border-[#2c3e50]/20 bg-white/55 px-3 py-1.5 text-xs font-semibold text-[#2c3e50] hover:bg-white/85 transition-all"
              >
                <User className="h-3.5 w-3.5" />
                <span className="max-w-[120px] truncate">{profile?.full_name || user.email}</span>
              </Link>
              <button
                type="button"
                onClick={() => signOut()}
                title="Sign out"
                className="rounded-full border border-[#2c3e50]/20 bg-white/55 p-2 text-[#2c3e50] hover:bg-white/85 transition-all"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <Link
              to="/auth"
              className="rounded-full bg-[#2c3e50] px-4 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#34495e] transition-all"
            >
              {t('nav_signin')}
            </Link>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          aria-label="Toggle menu"
          onClick={() => setMobileOpen((v) => !v)}
          className="md:hidden justify-self-end self-center flex items-center justify-center rounded-xl border border-[#2c3e50]/20 bg-white/55 p-2 text-[#2c3e50] hover:bg-white/85"
        >
          {mobileOpen ? <X className="h-5 w-5" strokeWidth={2.75} /> : <Menu className="h-5 w-5" strokeWidth={2.75} />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-white/50 px-4 py-3 space-y-1 rounded-b-2xl">
          <div className="flex items-center gap-1.5 pb-2 mb-1 border-b border-white/50">
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLang(opt.id)}
                className={`flex-1 rounded-xl py-2 text-xs font-extrabold transition ${
                  lang === opt.id
                    ? 'bg-[#2c3e50] text-white shadow-xs'
                    : 'bg-white/60 text-[#2c3e50] hover:bg-white'
                }`}
              >
                {opt.label === 'EN' ? 'English' : opt.label === 'සිං' ? 'සිංහල' : 'தமிழ்'}
              </button>
            ))}
          </div>
          <Link
            to="/"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2 rounded-xl px-3 py-3 text-sm font-bold text-[#2c3e50] hover:bg-white/60"
          >
            <Search className="h-4 w-4" />
            <span>Book Seats</span>
          </Link>
          <button
            type="button"
            onClick={() => scrollToSection('results-section', 'departures')}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-3 text-left text-sm font-bold text-[#2c3e50] hover:bg-white/60"
          >
            <Map className="h-4 w-4" />
            <span>Live Departures</span>
          </button>
          <Link
            to="/my-bookings"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2 rounded-xl px-3 py-3 text-sm font-bold text-[#2c3e50] hover:bg-white/60"
          >
            <Ticket className="h-4 w-4" />
            <span>My Bookings</span>
          </Link>
          {isAdminOrStaff && (
            <Link
              to="/admin"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2 rounded-xl px-3 py-3 text-sm font-bold text-[#B45309] hover:bg-white/60"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Admin Dashboard</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => {
              toggleTheme();
              setMobileOpen(false);
            }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-3 text-left text-sm font-bold text-[#2c3e50] hover:bg-white/60"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 text-[#FDE68A]" /> : <Moon className="h-4 w-4" />}
            <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
          <a
            href="tel:+94112345678"
            className="flex items-center gap-2 rounded-xl px-3 py-3 text-sm font-bold text-[#34495e] hover:bg-white/60"
          >
            <Phone className="h-4 w-4" />
            <span>24/7 Support: +94 11 234 5678</span>
          </a>
          <div className="pt-2 border-t border-white/50">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  signOut();
                  setMobileOpen(false);
                }}
                className="w-full rounded-xl px-3 py-3 text-left text-sm font-bold text-red-700 hover:bg-red-500/15"
              >
                Sign Out ({profile?.full_name || user.email})
              </button>
            ) : (
              <Link
                to="/auth"
                onClick={() => setMobileOpen(false)}
                className="block w-full rounded-xl bg-[#2c3e50] px-4 py-3 text-center text-sm font-bold text-white"
              >
                Sign In / Register
              </Link>
            )}
          </div>
        </div>
      )}
      </header>
    </div>
  );
}
