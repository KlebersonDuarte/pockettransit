import { useEffect, useState } from 'react';
import type { ComingBus } from './useComing';
import { ageOf } from './useComing';

const TICK_MILLIS = 5_000;

/** In steps of ten seconds until the first minute. */
export function useAge(bus: ComingBus): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick(tick => tick + 1), TICK_MILLIS);
    return () => clearInterval(timer);
  }, []);
  const age = ageOf(bus);
  return age < 60 ? Math.max(10, Math.floor(age / 10) * 10) : Math.floor(age);
}
