import { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, X } from 'lucide-react';

interface StopSearchInputProps {
  id?: string;
  label?: string;
  placeholder: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  variant?: 'hero' | 'light';
}

export function StopSearchInput({
  id,
  label,
  placeholder,
  value,
  options,
  onChange,
  ariaLabel,
  variant = 'hero',
}: StopSearchInputProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    const starts = options.filter((o) => o.toLowerCase().startsWith(q));
    const contains = options.filter(
      (o) => !o.toLowerCase().startsWith(q) && o.toLowerCase().includes(q)
    );
    return [...starts, ...contains];
  }, [options, query]);

  const pick = (stop: string) => {
    setQuery(stop);
    onChange(stop);
    setOpen(false);
  };

  const isHero = variant === 'hero';

  return (
    <div ref={wrapRef} className="relative w-full">
      <div
        className={
          isHero
            ? 'hero-field-shell relative flex h-10 sm:h-12 w-full items-center rounded-2xl md:rounded-full bg-white/15 hover:bg-white/25 focus-within:bg-[#022B3A]/70 backdrop-blur-md border border-white/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] pl-3.5 pr-2 transition-colors'
            : 'relative flex h-10 sm:h-11 w-full items-center rounded-xl border border-[#bdc3c7] bg-white pl-3 pr-2 focus-within:border-[#2c3e50] focus-within:ring-2 focus-within:ring-[#2c3e50]/15'
        }
      >
        <MapPin
          className={`h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 ${
            isHero ? 'text-white drop-shadow' : 'text-[#64748B]'
          }`}
        />
        {label && (
          <span
            className={`ml-1.5 shrink-0 text-xs sm:text-sm font-extrabold uppercase tracking-wide ${
              isHero
                ? 'text-white/85 [text-shadow:0_1px_4px_rgba(0,0,0,0.75)]'
                : 'text-[#64748B]'
            }`}
          >
            {label}:
          </span>
        )}
        <input
          id={id}
          type="text"
          autoComplete="off"
          aria-label={ariaLabel || placeholder}
          placeholder={placeholder}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            const v = e.target.value;
            setQuery(v);
            onChange(v);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
            if (e.key === 'Enter' && open && filtered.length > 0) {
              e.preventDefault();
              pick(filtered[0]);
            }
          }}
          className={
            isHero
              ? 'h-full w-full min-w-0 bg-transparent pl-1.5 pr-1 text-sm sm:text-base font-bold text-white placeholder:text-white/65 placeholder:font-semibold [text-shadow:0_1px_4px_rgba(0,0,0,0.75)] focus:outline-none'
              : 'h-full w-full min-w-0 bg-transparent pl-1.5 pr-1 text-sm font-semibold text-[#0F172A] placeholder:text-slate-400 focus:outline-none'
          }
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery('');
              onChange('');
              setOpen(true);
            }}
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition ${
              isHero
                ? 'text-white/80 hover:bg-white/20 hover:text-white'
                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
            }`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-60 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-[0_18px_48px_rgba(2,43,58,0.28)]">
          {filtered.length === 0 ? (
            <p className="px-3 py-2.5 text-xs font-medium text-slate-500">
              No matching stop found
            </p>
          ) : (
            filtered.map((stop) => {
              const isMatch = stop.toLowerCase() === value.trim().toLowerCase();
              return (
                <button
                  key={stop}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(stop);
                  }}
                  className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold transition ${
                    isMatch
                      ? 'bg-[#E1E5F2] text-[#022B3A]'
                      : 'text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1F7A8C]" />
                  <span className="truncate">{stop}</span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
