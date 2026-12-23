import type { RideStep } from '../src/core/answers';
import type { Piece } from '../src/trip/journeys';
import { inkOver, layoutRail, tubePath } from '../src/trip/rail';

const walk = (seconds: number): Piece => ({ kind: 'walk', seconds });
const wait = (seconds: number): Piece => ({ kind: 'wait', seconds });
const ride = (number: string, seconds: number): Piece => ({
  kind: 'ride',
  seconds,
  ride: { line: { number, name: '', color: '#FF7F2A' } } as RideStep,
});

const TRIP = [walk(300), ride('5106', 1200), wait(400), ride('62', 600)];

it('fills the whole width without gaps', () => {
  const items = layoutRail(TRIP, 300, 1)!;
  expect(items).toHaveLength(3);
  let x = 0;
  for (const item of items) {
    expect(item.x).toBeCloseTo(x);
    expect(item.width).toBeGreaterThanOrEqual(30);
    x += item.width;
  }
  expect(x).toBeCloseTo(300);
});

it('bends the tube only between two rides', () => {
  expect(tubePath(layoutRail(TRIP, 300, 1)!).match(/C/g)).toHaveLength(1);
  const apart = [ride('1', 60), walk(60), ride('2', 60)];
  const path = tubePath(layoutRail(apart, 300, 1)!);
  expect(path).not.toContain('C');
  expect(path.match(/M/g)).toHaveLength(2);
});

it('gives up when the plates do not fit', () => {
  const long = [1, 2, 3, 4].map(number => ride(`SC0${number}A`, 300));
  expect(layoutRail(long, 260, 2)).toBeNull();
  expect(layoutRail(long, 800, 1)).not.toBeNull();
});

it('survives a trip without duration', () => {
  expect(layoutRail([ride('1', 0)], 200, 1)![0].width).toBe(200);
});

it.each([
  ['#FFFFFF', '#2E1030'],
  ['#FF7F2A', '#2E1030'],
  ['#000000', '#FFFFFF'],
  ['#1E3A8A', '#FFFFFF'],
])('writes over %s with %s', (color, ink) => {
  expect(inkOver(color)).toBe(ink);
});
