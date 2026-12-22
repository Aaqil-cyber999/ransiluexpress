import { Check } from 'lucide-react';

const STEPS = ['Select Seats', 'Details & Pay', 'E-Ticket'];

export function BookingStepper({ currentStep }: { currentStep: number }) {
  // Map legacy 1..7 step numbers smoothly onto the 3 crisp steps
  const activeStep = currentStep <= 4 ? 1 : currentStep <= 6 ? 2 : 3;

  return (
    <div className="w-full py-2 no-print">
      <ol className="mx-auto flex max-w-md items-center justify-between gap-2 rounded-full liquid-glass px-4 py-2">
        {STEPS.map((label, idx) => {
          const stepNum = idx + 1;
          const done = stepNum < activeStep;
          const active = stepNum === activeStep;
          return (
            <li key={label} className="flex flex-1 items-center last:flex-none">
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold transition-all ${
                    done
                      ? 'bg-emerald-600 text-white'
                      : active
                        ? 'bg-[#2c3e50] text-[#FDE68A] shadow-xs'
                        : 'bg-[#bdc3c7]/50 text-[#34495e]'
                  }`}
                >
                  {done ? <Check className="h-3.5 w-3.5" /> : stepNum}
                </span>
                <span
                  className={`text-xs whitespace-nowrap transition-colors ${
                    active
                      ? 'font-extrabold text-[#2c3e50]'
                      : done
                        ? 'font-bold text-emerald-700'
                        : 'font-semibold text-[#34495e]/75'
                  }`}
                >
                  {label}
                </span>
              </div>
              {idx < STEPS.length - 1 && (
                <div className={`mx-2 h-px flex-1 ${done ? 'bg-emerald-500/60' : 'bg-[#bdc3c7]'}`} />
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
