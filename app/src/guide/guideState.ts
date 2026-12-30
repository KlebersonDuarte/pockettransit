import {
  currentTrip,
  endTrip,
  onTripUpdate,
  readNote,
  startTrip,
  writeNote,
} from '../core/transitCore';
import { goToStart, navigation, openGuide } from '../state/navigation';
import { createStore } from '../state/store';
import type { Course } from './course';

export type TripEvent =
  | { event: 'getOff'; ride: number; isEstimated: boolean }
  | { event: 'passed'; ride: number }
  | { event: 'offPath'; ride: number }
  | { event: 'over'; isArrival: boolean };

/** Answer of rust/bindings/src/guide.rs. */
export type TripUpdate = {
  events: TripEvent[];
  stage: 'toStop' | 'onBus' | 'toDestination';
  ride: number;
  ridden: number;
  nextStop: number;
  stopsLeft: number;
  metersLeft: number | null;
  arrival: number;
  isEstimated: boolean;
  isOffPath: boolean;
  hasPassed: boolean;
  mustGetOff: boolean;
  isOver: boolean;
};

export type GuideState = {
  course: Course;
  update: TripUpdate | null;
  hasArrived: boolean;
} | null;

const NOTICE = 'guide-notice';

export const guide = createStore<GuideState>(null);
let isListening = false;

export const isRunning = (state: GuideState) =>
  state !== null && !state.hasArrived;

function listen() {
  if (isListening) return;
  isListening = true;
  onTripUpdate(receive);
}

function receive(text: string) {
  const state = guide.get();
  if (!isRunning(state)) return;
  if (!text) return leave();
  const update: TripUpdate = JSON.parse(text);
  // An answer about the trip before this one.
  if (!state!.course.rides[update.ride]) return;
  const isArrival = update.events.some(
    event => event.event === 'over' && event.isArrival,
  );
  if (update.isOver && !isArrival) return leave();
  guide.set({ course: state!.course, update, hasArrived: isArrival });
}

function leave() {
  guide.set(null);
  const isShown = navigation
    .get()
    .screens.some(screen => screen.name === 'guide');
  if (isShown) goToStart();
}

export async function beginTrip(course: Course) {
  listen();
  await startTrip(JSON.stringify(course));
  guide.set({ course, update: null, hasArrived: false });
  openGuide();
}

/** Shows the trip that was going on when the application was closed. */
export async function continueTrip() {
  if (guide.get()) return;
  listen();
  const running = await currentTrip().catch(() => null);
  if (!running || guide.get()) return;
  guide.set({
    course: JSON.parse(running.course),
    update: running.update && JSON.parse(running.update),
    hasArrived: false,
  });
  openGuide();
}

export function finishTrip() {
  if (isRunning(guide.get())) endTrip();
  leave();
}

export const hasSeenNotice = () => readNote(NOTICE) !== null;
export const rememberNotice = () => writeNote(NOTICE, 'seen');
