import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bus, Eye, EyeOff } from 'lucide-react';
import { supabase } from '../lib/supabase';

export default function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setError(null);
    setMessage(null);
    setGoogleLoading(true);
    const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}`;
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    if (err) {
      setGoogleLoading(false);
      setError(err.message);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);

    if (mode === 'signin') {
      const { data: authData, error: err } = await supabase.auth.signInWithPassword({ email, password });
      if (err) {
        setLoading(false);
        setError(err.message);
        return;
      }
      const uid = authData.user?.id;
      if (uid) {
        const { data: prof } = await supabase
          .from('profiles')
          .select('role, is_blocked, blocked_reason')
          .eq('id', uid)
          .single();
        if (prof?.is_blocked) {
          await supabase.auth.signOut();
          setLoading(false);
          setError(
            prof.blocked_reason
              ? `This account has been blocked. Reason: ${prof.blocked_reason}`
              : 'This account has been blocked. Please contact support.'
          );
          return;
        }
        setLoading(false);
        if (prof?.role === 'super_admin' || prof?.role === 'admin' || prof?.role === 'staff') {
          navigate('/admin');
        } else {
          navigate('/my-bookings');
        }
        return;
      }
      setLoading(false);
      navigate('/my-bookings');
    } else {
      const { error: err } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName, phone },
        },
      });
      setLoading(false);
      if (err) {
        setError(err.message);
      } else {
        setMessage('Account created! Please check your email if verification is enabled, or sign in now.');
      }
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:py-16 animate-fade-in">
      <div className="rounded-2xl border border-[#E5E5E5] bg-white p-6 sm:p-8 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0B1F3A] text-[#FBBF24]">
            <Bus className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#171717]">
              {mode === 'signin' ? 'Sign in to Ransilu Express' : 'Create your account'}
            </h1>
            <p className="text-xs text-[#737373]">Manage your upcoming bus tickets & bookings</p>
          </div>
        </div>

        {/* Continue with Google (Supabase OAuth) */}
        <button
          type="button"
          disabled={googleLoading || loading}
          onClick={handleGoogleSignIn}
          className="mt-6 flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-[#D4D4D4] bg-white px-4 text-sm font-semibold text-[#171717] shadow-2xs transition hover:bg-[#FAFAFA] hover:border-[#A3A3A3] active:scale-[0.99] disabled:opacity-50"
        >
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          <span>
            {googleLoading
              ? 'Redirecting to Google…'
              : mode === 'signin'
              ? 'Continue with Google'
              : 'Sign up with Google'}
          </span>
        </button>

        <div className="my-5 flex items-center gap-3">
          <span className="h-px flex-1 bg-[#E5E5E5]" />
          <span className="text-[11px] font-medium uppercase tracking-wider text-[#A3A3A3]">
            or with email
          </span>
          <span className="h-px flex-1 bg-[#E5E5E5]" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#525252]">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#E5E5E5] px-3.5 text-sm focus:border-[#0F172A] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#525252]">Phone Number</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="077 123 4567"
                  className="h-11 w-full rounded-xl border border-[#E5E5E5] px-3.5 text-sm focus:border-[#0F172A] focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#525252]">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 w-full rounded-xl border border-[#E5E5E5] px-3.5 text-sm focus:border-[#0F172A] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#525252]">Password</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 w-full rounded-xl border border-[#E5E5E5] px-3.5 pr-11 text-sm focus:border-[#0F172A] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#737373] transition-colors hover:bg-[#F5F5F5] hover:text-[#171717] active:scale-90"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && <p className="text-xs font-medium text-red-600">{error}</p>}
          {message && <p className="text-xs font-medium text-emerald-700">{message}</p>}

          <button
            type="submit"
            disabled={loading}
            className="h-11 w-full rounded-xl bg-[#0B1F3A] text-sm font-semibold text-white hover:bg-[#16325B] disabled:opacity-50"
          >
            {loading ? 'Please wait…' : mode === 'signin' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="mt-5 border-t border-[#E5E5E5] pt-4 text-center text-xs text-[#737373]">
          {mode === 'signin' ? (
            <>
              New to Ransilu Express?{' '}
              <button
                type="button"
                onClick={() => setMode('signup')}
                className="font-semibold text-[#0F172A] hover:underline"
              >
                Register now
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => setMode('signin')}
                className="font-semibold text-[#0F172A] hover:underline"
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
