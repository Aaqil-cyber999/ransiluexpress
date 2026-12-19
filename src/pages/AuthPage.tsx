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
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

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

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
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
