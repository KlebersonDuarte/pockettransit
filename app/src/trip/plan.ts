import type { Holiday, Moment, PlanAnswer, Point } from '../core/answers';
import { cityMoment, secondsBetween } from '../core/clock';
import type { Failure } from '../core/transitCore';
import { failureOf, locate, planTrip } from '../core/transitCore';
import { lastingSpot } from '../favorites/lasting';
import type { Navigation, Spot, TimeChoice } from '../state/navigation';
import { currentScreen, moveEnd, navigation } from '../state/navigation';
import { createStore } from '../state/store';
import type { Messages } from '../text/messages';

const FRESH_SECONDS = 120;
const SAME_PLACE_METERS = 25;

export type Plan = {
  key: string;
  /** Day from which the seconds of the answer are counted. */
  moment: Moment;
  /** The departures can still be taken, so the ones that left disappear. */
  isAhead: boolean;
  answer: PlanAnswer | null;
  failure: Failure | null;
};

export const plan = createStore<Plan | null>(null);

type Search = { from: Spot; to: Spot; time: TimeChoice; holiday: Holiday };

export function searchOf(state: Navigation): Search | null {
  const { from, to, time, holiday } = state;
  return from && to ? { from, to, time, holiday } : null;
}

export function keyOf({ from, to, time, holiday }: Search): string {
  return JSON.stringify([from.lat, from.lon, to.lat, to.lon, time, holiday]);
}

export function isSamePlace(from: Point, to: Point): boolean {
  const metersPerDegree = 111_320;
  const north = (to.lat - from.lat) * metersPerDegree;
  const east =
    (to.lon - from.lon) *
    metersPerDegree *
    Math.cos((from.lat * Math.PI) / 180);
  return Math.hypot(north, east) < SAME_PLACE_METERS;
}

/** A plan for "now" gets old. A plan for a chosen time does not. */
export function isOld(current: Plan, search: Search, now: Moment): boolean {
  return (
    search.time === null &&
    Math.abs(secondsBetween(current.moment, now)) > FRESH_SECONDS
  );
}

let latest = 0;

/** The answers of another version of the city are not valid, not even the one on the way. */
export function forgetPlan() {
  latest++;
  plan.set(null);
}

export async function calculate(search: Search, timeZone: string) {
  const key = keyOf(search);
  const now = cityMoment(timeZone, new Date());
  const { when, moment } = search.time ?? { when: 'leaveAfter', moment: now };
  const isAhead = secondsBetween(now, moment) > -60;
  const base = { key, moment, isAhead };
  const turn = ++latest;
  if (plan.get()?.key !== key) {
    plan.set({ ...base, answer: null, failure: null });
  }
  try {
    const { from, to, holiday } = search;
    const answer = await planTrip({ from, to, moment, when, holiday });
    if (turn === latest) plan.set({ ...base, answer, failure: null });
  } catch (error) {
    if (turn === latest) {
      plan.set({ ...base, answer: null, failure: failureOf(error) });
    }
  }
}

let isLocating = false;

/**
 * "My location" is another place after a while, so an old plan asks for it again.
 * The known place answers first, because finding the person can take long.
 */
export async function renew(
  search: Search,
  timeZone: string,
  messages: Messages,
) {
  const field = search.from.isHere ? 'from' : search.to.isHere ? 'to' : null;
  const isLookedAt = () => currentScreen(navigation.get()).name === 'ways';
  if (field && !isLookedAt()) return;
  calculate(search, timeZone);
  if (!field || isLocating) return;
  isLocating = true;
  const before = search[field];
  const spot = await locate().then(
    ({ lat, lon }): Spot =>
      isSamePlace(before, { lat, lon }) ? before : { ...before, lat, lon },
    () => lastingSpot(before, messages),
  );
  isLocating = false;
  const isWanted = navigation.get()[field] === before && isLookedAt();
  if (isWanted && spot !== before) moveEnd(field, spot);
}
