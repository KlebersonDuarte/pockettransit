// Answers of rust/bindings/src/answers.rs. The files in contracts/ keep both sides equal.

export type Point = { lat: number; lon: number };
export type Moment = { day: string; second: number };
export type When = 'leaveAfter' | 'arriveBy';
export type Holiday = 'sunday' | 'weekday';

export type PlaceKind =
  | 'stop'
  | 'street'
  | 'neighbourhood'
  | 'transport'
  | 'health'
  | 'education'
  | 'culture'
  | 'nature'
  | 'shopping'
  | 'food'
  | 'other';

export type FoundPlace = Point & {
  name: string;
  kind: PlaceKind;
  neighbourhood: string | null;
  stop: number | null;
};

export type StopPoint = Point & { stop: number; name: string };
export type Line = { number: string; name: string; color: string };
export type Walk = { meters: number; seconds: number };

export type WalkStep = Walk & {
  step: 'walk';
  from: StopPoint | null;
  to: StopPoint | null;
};

export type RideStep = {
  step: 'ride';
  line: Line;
  headsign: string;
  from: StopPoint;
  to: StopPoint;
  departure: number;
  arrival: number;
  isDepartureEstimated: boolean;
  isArrivalEstimated: boolean;
  pattern: number;
  trip: number;
  board: number;
  leave: number;
};

export type Step = WalkStep | RideStep;

export type TripOption = {
  departure: number;
  arrival: number;
  transfers: number;
  walkMeters: number;
  steps: Step[];
};

export type SpecialDay = {
  day: string;
  kind: 'regular' | 'holidayAsSunday' | 'holidayAsWeekday' | 'outsideTimetable';
};

export type NoPlanReason =
  | 'originOutsideCity'
  | 'destinationOutsideCity'
  | 'noStopNearOrigin'
  | 'noStopNearDestination'
  | 'walkIsBetter'
  | 'noService'
  | 'cancelled';

export type PlanAnswer =
  | {
      result: 'options';
      journeys: TripOption[][];
      walk: Walk;
      isOutsideWindow: boolean;
      specialDays: SpecialDay[];
    }
  | { result: 'none'; reason: NoPlanReason; walk: Walk | null };

export type LineDepartures = {
  line: Line;
  headsign: string;
  times: { second: number; isEstimated: boolean }[];
};

export type Departures = {
  stop: StopPoint;
  wheelchair: boolean | null;
  lines: LineDepartures[];
  specialDays: SpecialDay[];
};

export type ApproachingBus = {
  vehicle: string;
  /** With 1, the stop of the person is the next one. */
  stopsAway: number;
  meters: number;
  isWaiting: boolean;
};

export type RideDetails = {
  stops: (StopPoint & { seconds: number; isEstimated: boolean })[];
  path: [number, number][];
};
