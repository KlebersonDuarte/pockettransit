import { useEffect, useState } from 'react';
import type { CoreFailure, Place, WalkingEstimate } from '../core/transitCore';
import { estimateWalk, failureOf } from '../core/transitCore';

const SAME_PLACE_METERS = 20;

export function isSamePlace(estimate: WalkingEstimate): boolean {
  return estimate.meters < SAME_PLACE_METERS;
}

export type WalkState = {
  destination: Place;
  estimate: WalkingEstimate | null;
  failure: CoreFailure | null;
};

// The screen is created again when the text size changes, but this module stays.
let lastDestination: Place | null = null;

export function useWalk(origin: Place, firstDestination: Place) {
  const [destination, setDestination] = useState(
    lastDestination ?? firstDestination,
  );
  const [state, setState] = useState<WalkState>({
    destination,
    estimate: null,
    failure: null,
  });

  useEffect(() => {
    let current = true;
    lastDestination = destination;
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
