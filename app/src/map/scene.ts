import type { Point } from '../core/answers';
import type { TripShape } from './shape';

export type LiveMark = Point & { vehicle: string; line: string; at: number };

/** What the map shows besides the city. Each screen sets its own. */
export type Scene = {
  from: Point | null;
  to: Point | null;
  shape: TripShape | null;
  /** The bus of the trip in progress. */
  bus: Point | null;
  /** Buses that the city sees coming. */
  live: LiveMark[];
  /** Shown together, instead of the whole trip. */
  look: Point[] | null;
  /** A single place in the middle of the visible part. */
  focus: Point | null;
};

export const NO_SCENE: Scene = {
  from: null,
  to: null,
  shape: null,
  bus: null,
  live: [],
  look: null,
  focus: null,
};
