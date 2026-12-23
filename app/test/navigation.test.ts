import {
  chooseSpot,
  chooseTime,
  currentScreen,
  go,
  goBack,
  navigation,
  swapEnds,
} from '../src/state/navigation';

const a = { name: 'A', lat: 1, lon: 1 };
const b = { name: 'B', lat: 2, lon: 2 };
const names = () => navigation.get().screens.map(screen => screen.name);

beforeEach(() => navigation.reset());

it('asks for the end that is missing', () => {
  go({ name: 'search', field: 'to' });
  chooseSpot('to', b);
  expect(currentScreen(navigation.get())).toEqual({
    name: 'search',
    field: 'from',
  });
  chooseSpot('from', a);
  expect(names()).toEqual(['start', 'ways']);
});

it('opens one screen when it is touched twice', () => {
  go({ name: 'about' });
  go({ name: 'about' });
  expect(names()).toEqual(['start', 'about']);
});

it('goes back one step and then lets the app close', () => {
  chooseSpot('to', b);
  expect(goBack()).toBe(true);
  expect(navigation.get().to).toBeNull();
  expect(goBack()).toBe(false);
});

it('returns to the ways after choosing the time', () => {
  chooseSpot('to', b);
  chooseSpot('from', a);
  go({ name: 'time' });
  const moment = { day: '2026-12-24', second: 0 };
  chooseTime({ when: 'arriveBy', moment });
  expect(names()).toEqual(['start', 'ways']);
  expect(navigation.get().time?.moment).toBe(moment);
});

it('swaps the ends', () => {
  chooseSpot('to', b);
  chooseSpot('from', a);
  swapEnds();
  expect(navigation.get()).toMatchObject({ from: b, to: a });
});
