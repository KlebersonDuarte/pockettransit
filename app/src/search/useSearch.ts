import { useEffect, useState } from 'react';
import type { FoundPlace, Point } from '../core/answers';
import { findPlaces } from '../core/transitCore';

const TYPING_MILLIS = 130;

export type Found = { text: string; places: FoundPlace[] };

/** Results of the last text. Late answers of other texts are ignored. */
export function useSearch(text: string, near: Point | null): Found | null {
  const [found, setFound] = useState<Found | null>(null);
  const words = text.trim();

  useEffect(() => {
    if (!words) {
      setFound(null);
      return;
    }
    let isCurrent = true;
    const timer = setTimeout(() => {
      findPlaces(words, near).then(
        places => isCurrent && setFound({ text: words, places }),
        () => isCurrent && setFound({ text: words, places: [] }),
      );
    }, TYPING_MILLIS);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [words, near]);

  return words ? found : null;
}
