import { useEffect, useState } from 'react';
import { calculateCountdown, type CountdownParts } from '../utils/countdown';

export function useCountdown(targetIso: string, enabled = true): CountdownParts {
  const [parts, setParts] = useState<CountdownParts>(() =>
    calculateCountdown(targetIso, Date.now())
  );

  useEffect(() => {
    if (!enabled || !targetIso) return;
    setParts(calculateCountdown(targetIso, Date.now()));
    const interval = window.setInterval(() => {
      setParts(calculateCountdown(targetIso, Date.now()));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [targetIso, enabled]);

  return parts;
}
