import type { PlanAnswer, RideStep, Step, TripOption } from '../core/answers';

export function isRide(step: Step): step is RideStep {
  return step.step === 'ride';
}

export function ridesOf(option: TripOption): RideStep[] {
  return option.steps.filter(isRide);
}

export function isEstimated(option: TripOption): boolean {
  return ridesOf(option).some(
    ride => ride.isDepartureEstimated || ride.isArrivalEstimated,
  );
}

/** Which of the two times that name an option are approximate. */
export function estimatedEnds(option: TripOption) {
  const rides = ridesOf(option);
  return {
    departure: rides[0]?.isDepartureEstimated ?? false,
    arrival: rides[rides.length - 1]?.isArrivalEstimated ?? false,
  };
}

/** Removes the departures that the person can no longer take. */
export function stillPossible(
  journeys: TripOption[][],
  now: number,
): TripOption[][] {
  const possible = journeys
    .map(options => options.filter(option => option.departure >= now))
    .filter(options => options.length > 0);
  const isUnchanged =
    possible.length === journeys.length &&
    possible.every((options, i) => options.length === journeys[i].length);
  return isUnchanged ? journeys : possible;
}

export type Piece =
  | { kind: 'walk' | 'wait'; seconds: number }
  | { kind: 'ride'; seconds: number; ride: RideStep };

/** The trip in the order that it happens, with the time spent waiting. */
export function piecesOf(option: TripOption): Piece[] {
  const pieces: Piece[] = [];
  let now = option.departure;
  for (const step of option.steps) {
    if (!isRide(step)) {
      pieces.push({ kind: 'walk', seconds: step.seconds });
      now += step.seconds;
      continue;
    }
    if (step.departure > now) {
      pieces.push({ kind: 'wait', seconds: step.departure - now });
    }
    pieces.push({
      kind: 'ride',
      seconds: step.arrival - step.departure,
      ride: step,
    });
    now = step.arrival;
  }
  return pieces;
}

/** The same minutes that the clock times of the trip show. */
export function durationOf({ departure, arrival }: TripOption): number {
  return (Math.floor(arrival / 60) - Math.floor(departure / 60)) * 60;
}

export type Remark = 'fastest' | 'fewestTransfers' | 'leastWalking';

/** What is special about each way, compared with the others. */
export function remarksOf(journeys: TripOption[][]): Remark[][] {
  const first = journeys.map(options => options[0]);
  const values: [Remark, (option: TripOption) => number][] = [
    ['fastest', option => option.arrival - option.departure],
    ['fewestTransfers', option => option.transfers],
    ['leastWalking', option => option.walkMeters],
  ];
  const remarks: Remark[][] = first.map(() => []);
  if (first.length < 2) return remarks;
  for (const [remark, value] of values) {
    const all = first.map(value);
    const best = Math.min(...all);
    const winners = all.filter(other => other === best).length;
    if (winners === 1) remarks[all.indexOf(best)].push(remark);
  }
  return remarks;
}

export type OptionsAnswer = Extract<PlanAnswer, { result: 'options' }>;
