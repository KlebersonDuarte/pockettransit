import { useEffect, useState } from 'react';
import type { CoreFailure, Place, WalkingEstimate } from '../core/transitCore';
import { estimateWalk, failureOf } from '../core/transitCore';

export type WalkState = {
  destination: Place;
  estimate: WalkingEstimate | null;
  failure: CoreFailure | null;
};

export function useWalk(origin: Place, firstDestination: Place) {
  const [destination, setDestination] = useState(firstDestination);
  const [state, setState] = useState<WalkState>({
    destination: firstDestination,
    estimate: null,
    failure: null,
  });

  useEffect(() => {
    let current = true;
    estimateWalk(origin, destination).then(
      estimate => current && setState({ destination, estimate, failure: null }),
      error =>
        current &&
        setState({ destination, estimate: null, failure: failureOf(error) }),
    );
    return () => {
      current = false;
    };
  }, [origin, destination]);

  return { destination, walk: state, choose: setDestination };
}
