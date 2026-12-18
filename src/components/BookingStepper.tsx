import { Check } from 'lucide-react';

const STEPS = [
  'Search',
  'Choose Bus',
  'Select Seats',
  'Passengers',
  'Details',
  'Review',
  'Confirmed',
];

export function BookingStepper({ currentStep }: { currentStep: number }) {
  return (
    <div className="w-full py-3 no-print">
      {/* Mobile compact indicator */}
      <div className="flex items-center justify-between sm:hidden rounded-xl border border-[#E5E5E5] bg-white px-3.5 py-2.5">
        <span className="text-xs font-semibold text-[#0F172A]">
          Step {currentStep} of {STEPS.length}
        </span>
        <span className="text-xs font-medium text-[#737373]">{STEPS[currentStep - 1]}</span>
      </div>

      {/* Desktop stepper */}
      <ol className="hidden sm:flex items-center justify-between gap-1">
        {STEPS.map((label, idx) => {
          const stepNum = idx + 1;
          const done = stepNum < currentStep;
          const active = stepNum === currentStep;
          return (
            <li key={label} className="flex flex-1 items-center">
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors ${
                    done
                      ? 'bg-emerald-600 text-white'
                      : active
                        ? 'bg-[#0F172A] text-white'
                        : 'bg-[#E5E5E5] text-[#737373]'
                  }`}
                >
                  {done ? <Check className="h-3.5 w-3.5" /> : stepNum}
                </span>
                <span
                  className={`text-xs font-medium whitespace-nowrap ${
                    active ? 'text-[#171717] font-semibold' : done ? 'text-emerald-700' : 'text-[#737373]'
                  }`}
                >
                  {label}
                </span>
              </div>
              {idx < STEPS.length - 1 && (
                <div className={`mx-2 h-px flex-1 ${done ? 'bg-emerald-300' : 'bg-[#E5E5E5]'}`} />
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
