import { useCountdown } from '../hooks/useCountdown';
import { padTwo } from '../utils/countdown';

interface CountdownTimerProps {
  targetIso: string;
  enabled: boolean;
  label?: string;
}

export function CountdownTimer({ targetIso, enabled, label }: CountdownTimerProps) {
  const { days, hours, minutes, seconds, isExpired, isValid } = useCountdown(targetIso, enabled);

  if (!enabled || !isValid) return null;

  const segments = [
    { value: padTwo(days), unit: 'Days' },
    { value: padTwo(hours), unit: 'Hours' },
    { value: padTwo(minutes), unit: 'Minutes' },
    { value: padTwo(seconds), unit: 'Seconds' },
  ];

  return (
    <div aria-label={label || 'Event countdown'} className="w-full">
      <div className="flex items-center justify-between gap-4 mb-3">
        <p className="text-xs font-medium text-slate-300">
          {label || 'Submission deadline'}
        </p>
        {isExpired && (
          <span className="text-xs font-medium text-[#A855F7]">Countdown completed</span>
        )}
      </div>

      <div className="glass-card grid grid-cols-4 divide-x divide-white/[0.08] rounded-xl">
        {segments.map((seg) => (
          <div key={seg.unit} className="px-3 py-4 sm:px-5 sm:py-5 text-center">
            <div className="font-mono tabular-nums text-2xl sm:text-4xl font-semibold tracking-tight text-white">
              {seg.value}
            </div>
            <div className="mt-1 text-[11px] sm:text-xs text-slate-400">{seg.unit}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
