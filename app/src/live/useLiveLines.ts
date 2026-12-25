import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { serverAddress } from '../core/transitCore';
import type { LiveMessage, LiveVehicle } from './liveSource';
import { watchLines } from './liveSource';

export type LiveLines = {
  vehicles: Record<string, LiveVehicle[]>;
  /**
   * What the server clock said, how long this phone was on by then, and how many
   * seconds the clock of the phone was ahead.
   */
  clock: { second: number; millis: number; ahead: number };
};

const NOTHING: LiveLines = {
  vehicles: {},
  clock: { second: 0, millis: 0, ahead: 0 },
};

/** The clock of the phone can be wrong, and even change while the screen is open. */
export function serverSecond({ clock }: LiveLines): number {
  return clock.second + (performance.now() - clock.millis) / 1000;
}

export function merge(
  current: LiveLines,
  line: string,
  { vehicles, removed = [], now }: LiveMessage,
  isWhole: boolean,
): LiveLines {
  const gone = new Set([...removed, ...vehicles.map(bus => bus.vehicle)]);
  const kept = isWhole
    ? []
    : (current.vehicles[line] ?? []).filter(bus => !gone.has(bus.vehicle));
  return {
    vehicles: { ...current.vehicles, [line]: [...kept, ...vehicles] },
    clock: {
      second: now,
      millis: performance.now(),
      ahead: Date.now() / 1000 - now,
    },
  };
}

function useIsHidden(): boolean {
  const [isHidden, setIsHidden] = useState(
    () => AppState.currentState === 'background',
  );
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state =>
      setIsHidden(state === 'background'),
    );
    return () => subscription.remove();
  }, []);
  return isHidden;
}

/** Stays connected only while somebody can see the lines. */
export function useLiveLines(city: string, lines: string[]): LiveLines {
  const isHidden = useIsHidden();
  const wanted = isHidden ? '' : [...new Set(lines)].sort().join('\n');
  const [live, setLive] = useState(NOTHING);
  useEffect(() => {
    const server = serverAddress();
    if (!wanted || !server) return;
    const stop = watchLines(
      server,
      city,
      wanted.split('\n'),
      (line, message, isWhole) =>
        setLive(current => merge(current, line, message, isWhole)),
    );
    return () => {
      stop();
      setLive(NOTHING);
    };
  }, [city, wanted]);
  return live;
}
