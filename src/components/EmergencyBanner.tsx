import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

interface NoticeRow {
  message: string;
  is_active: boolean;
  updated_at?: string;
}

export function EmergencyBanner() {
  const [notice, setNotice] = useState<NoticeRow | null>(null);
  const [dismissedMsg, setDismissedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;

    const loadNotice = async () => {
      const { data } = await supabase
        .from('emergency_notices')
        .select('message, is_active, updated_at')
        .eq('id', 1)
        .maybeSingle();
      if (active && data) {
        setNotice(data as NoticeRow);
      }
    };

    void loadNotice();

    const channel = supabase
      .channel('public-emergency-notice')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'emergency_notices', filter: 'id=eq.1' },
        (payload) => {
          const next = payload.new as NoticeRow | undefined;
          if (next) {
            setNotice(next);
            setDismissedMsg(null);
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, []);

  const text = (notice?.message || '').trim();
  if (!notice?.is_active || !text || dismissedMsg === text) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="mx-auto mb-4 w-full max-w-2xl px-1 animate-fade-in"
    >
      <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300/80 bg-gradient-to-r from-[#7f1d1d]/95 via-[#991b1b]/95 to-[#b45309]/95 px-4 py-3 text-left text-white shadow-[0_12px_32px_rgba(127,29,29,0.45)] backdrop-blur-md">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-amber-300/20 text-amber-200">
          <AlertTriangle className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-200">
            Important Notice
          </p>
          <p className="mt-0.5 text-xs sm:text-sm font-bold leading-snug text-white break-words">
            {text}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDismissedMsg(text)}
          aria-label="Dismiss notice"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white/90 transition hover:bg-white/25 active:scale-90"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
