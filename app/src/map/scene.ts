import type { Point } from '../core/answers';
import type { TripShape } from './shape';

/** What the map shows besides the city. Each screen sets its own. */
export type Scene = {
  from: Point | null;
  to: Point | null;
  shape: TripShape | null;
  /** The bus of the trip in progress. */
  bus: Point | null;
  /** A single place in the middle of the visible part. */
  focus: Point | null;
};

export const NO_SCENE: Scene = {
  from: null,
  to: null,
  shape: null,
  bus: null,
  focus: null,
};
