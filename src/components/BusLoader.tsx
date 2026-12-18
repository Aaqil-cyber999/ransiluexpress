import { Bus } from 'lucide-react';

interface BusLoaderProps {
  message?: string;
  fullScreen?: boolean;
}

export function BusLoader({ message = 'Loading Ransilu Express…', fullScreen = false }: BusLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center px-4 ${
        fullScreen ? 'min-h-[60vh]' : 'py-12'
      }`}
    >
      <div className="liquid-glass rounded-3xl px-8 py-7 flex flex-col items-center gap-3 max-w-xs w-full">
        <div className="relative flex flex-col items-center w-36">
          <div className="animate-bus-drive flex h-12 w-12 items-center justify-center rounded-2xl bg-[#2c3e50] text-[#FDE68A] shadow-md">
            <Bus className="h-6 w-6" />
          </div>
          <div className="mt-2 h-1 w-full rounded-full animate-road-dash opacity-60" />
        </div>
        <p className="text-sm font-semibold text-[#2c3e50] text-center">{message}</p>
        <p className="text-[11px] text-[#34495e] text-center">Fetching live schedules &amp; seats</p>
      </div>
    </div>
  );
}
