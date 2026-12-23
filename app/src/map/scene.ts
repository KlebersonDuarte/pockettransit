import type { Point } from '../core/answers';
import type { Spot } from '../state/navigation';
import type { TripShape } from './shape';

/** What the map shows besides the city. Each screen sets its own. */
export type Scene = {
  from: Spot | null;
  to: Spot | null;
  shape: TripShape | null;
  /** A single place in the middle of the visible part. */
  focus: Point | null;
};

export const NO_SCENE: Scene = {
  from: null,
  to: null,
  shape: null,
  focus: null,
};
