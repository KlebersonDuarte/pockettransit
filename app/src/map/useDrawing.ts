import { useEffect, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

const DRAWING_MILLIS = 1100;
const FRAME_MILLIS = 33;

/** Goes from 0 to 1 when there is something new to draw. */
export function useDrawing(subject: unknown): number {
  const reducedMotion = useReducedMotion();
  const [part, setPart] = useState(1);

  useEffect(() => {
    if (!subject || reducedMotion) {
      setPart(1);
      return;
    }
    const start = Date.now();
    setPart(0);
    const timer = setInterval(() => {
      const time = Math.min(1, (Date.now() - start) / DRAWING_MILLIS);
      setPart(1 - (1 - time) ** 3);
      if (time === 1) clearInterval(timer);
    }, FRAME_MILLIS);
    return () => clearInterval(timer);
  }, [subject, reducedMotion]);

  return part;
}
