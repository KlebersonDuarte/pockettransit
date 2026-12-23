import { useCallback, useEffect, useState } from 'react';
import type { CoreFailure } from '../core/transitCore';
import { failureOf, prepareBundledCity } from '../core/transitCore';

export type BundledMapState =
  | { status: 'preparing' }
  | { status: 'ready'; path: string }
  | { status: 'failed'; failure: CoreFailure };

export function useBundledMap() {
  const [state, setState] = useState<BundledMapState>({ status: 'preparing' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setState({ status: 'preparing' });
    prepareBundledCity().then(
      path => current && setState({ status: 'ready', path }),
      error =>
        current && setState({ status: 'failed', failure: failureOf(error) }),
    );
    return () => {
      current = false;
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt(value => value + 1), []);
  const fail = useCallback(
    () => setState({ status: 'failed', failure: 'unexpected' }),
    [],
  );

  return { state, retry, fail };
}
