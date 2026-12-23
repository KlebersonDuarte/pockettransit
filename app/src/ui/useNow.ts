import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { Moment } from '../core/answers';
import { cityMoment } from '../core/clock';

const TICK_MILLIS = 15_000;

/** Time in the city. It is read again when the app comes back. */
export function useNow(timeZone: string): Moment {
  const [now, setNow] = useState(() => cityMoment(timeZone, new Date()));
  useEffect(() => {
    const read = () => setNow(cityMoment(timeZone, new Date()));
    const timer = setInterval(read, TICK_MILLIS);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') read();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [timeZone]);
  return now;
}
