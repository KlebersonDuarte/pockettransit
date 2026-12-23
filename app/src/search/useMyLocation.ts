import { useCallback, useEffect, useRef, useState } from 'react';
import { PermissionsAndroid } from 'react-native';
import type { Point } from '../core/answers';
import type { Failure } from '../core/transitCore';
import { failureOf, locate } from '../core/transitCore';

const { ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION } =
  PermissionsAndroid.PERMISSIONS;

export type Locating =
  | { status: 'idle' }
  | { status: 'locating' }
  | { status: 'failed'; failure: Failure; isBlocked: boolean };

export function useMyLocation(onFound: (point: Point) => void) {
  const [state, setState] = useState<Locating>({ status: 'idle' });
  const isMounted = useRef(true);
  const isBusy = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const start = useCallback(async () => {
    if (isBusy.current) return;
    isBusy.current = true;
    setState({ status: 'locating' });
    let isBlocked = false;
    try {
      const answers = await PermissionsAndroid.requestMultiple([
        ACCESS_FINE_LOCATION,
        ACCESS_COARSE_LOCATION,
      ]);
      isBlocked = answers[ACCESS_COARSE_LOCATION] === 'never_ask_again';
      const point = await locate();
      if (isMounted.current) onFound(point);
    } catch (error) {
      if (isMounted.current) {
        const failure = failureOf(error);
        setState({
          status: 'failed',
          failure,
          isBlocked: isBlocked && failure === 'location_denied',
        });
      }
    } finally {
      isBusy.current = false;
    }
  }, [onFound]);

  return { state, start };
}
