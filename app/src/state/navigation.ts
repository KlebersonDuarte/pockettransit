import type { Holiday, Moment, Point, TripOption, When } from '../core/answers';
import { createStore } from './store';

/** A place chosen by the person. */
export type Spot = Point & { name: string; isHere?: boolean };

export type Field = 'from' | 'to' | 'home' | 'work';

export type TimeChoice = { when: When; moment: Moment } | null;

export type Screen =
  | { name: 'start' }
  | { name: 'search'; field: Field }
  | { name: 'pick'; field: Field }
  | { name: 'ways' }
  | { name: 'time' }
  | { name: 'trip'; options: TripOption[]; chosen: number; day: string }
  | { name: 'prepare'; option: TripOption; day: string }
  | { name: 'guide' }
  | { name: 'stop'; stop: number }
  | { name: 'about' }
  | { name: 'cities' }
  | { name: 'licenses' }
  | { name: 'license'; index: number };

export type Navigation = {
  screens: Screen[];
  from: Spot | null;
  to: Spot | null;
  /** Nothing means now. */
  time: TimeChoice;
  holiday: Holiday;
};

const initial: Navigation = {
  screens: [{ name: 'start' }],
  from: null,
  to: null,
  time: null,
  holiday: 'sunday',
};

export const navigation = createStore(initial);

export function currentScreen({ screens }: Navigation): Screen {
  return screens[screens.length - 1];
}

function isSame(a: Screen, b: Screen): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function go(screen: Screen) {
  navigation.set(current =>
    isSame(currentScreen(current), screen)
      ? current
      : { ...current, screens: [...current.screens, screen] },
  );
}

/** Returns whether there was a screen to go back to. */
export function goBack(): boolean {
  const { screens } = navigation.get();
  if (screens.length === 1) return false;
  navigation.set(current => {
    const rest = current.screens.slice(0, -1);
    return rest.length === 1
      ? { ...initial, holiday: current.holiday }
      : { ...current, screens: rest };
  });
  return true;
}

export function goToStart() {
  navigation.set({ ...initial, holiday: navigation.get().holiday });
}

export function openGuide() {
  navigation.set({
    ...initial,
    holiday: navigation.get().holiday,
    screens: [{ name: 'start' }, { name: 'guide' }],
  });
}

/** Keeps the place and moves to what is still missing. */
export function chooseSpot(field: 'from' | 'to', spot: Spot) {
  navigation.set(current => {
    const next = { ...current, [field]: spot };
    const missing = !next.to ? 'to' : !next.from ? 'from' : null;
    return {
      ...next,
      screens: [
        { name: 'start' },
        missing ? { name: 'search', field: missing } : { name: 'ways' },
      ],
    };
  });
}

/** Lines, trips and stops have other numbers in another version of the city. */
export function forgetNumbers() {
  navigation.set(current => ({
    ...current,
    screens: current.screens.filter(
      ({ name }) => !['trip', 'prepare', 'stop'].includes(name),
    ),
  }));
}

export function planBetween(from: Spot, to: Spot) {
  navigation.set(current => ({
    ...current,
    from,
    to,
    time: null,
    screens: [{ name: 'start' }, { name: 'ways' }],
  }));
}

export function moveEnd(field: 'from' | 'to', spot: Spot) {
  navigation.set(current => ({ ...current, [field]: spot }));
}

export function swapEnds() {
  navigation.set(current => ({
    ...current,
    from: current.to,
    to: current.from,
  }));
}

export function chooseTime(time: TimeChoice) {
  navigation.set(current => ({
    ...current,
    time,
    screens: current.screens.filter(screen => screen.name !== 'time'),
  }));
}

export function chooseHoliday(holiday: Holiday) {
  navigation.set(current => ({ ...current, holiday }));
}

export function chooseDeparture(chosen: number) {
  navigation.set(current => ({
    ...current,
    screens: current.screens.map(screen =>
      screen.name === 'trip' ? { ...screen, chosen } : screen,
    ),
  }));
}
