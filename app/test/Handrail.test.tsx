import { strapsFor } from '../src/walk/Handrail';

it.each([
  [0, 0],
  [1, 1],
  [180, 1],
  [181, 2],
  [36000, 7],
])('hangs straps for %d seconds: %d', (seconds, straps) => {
  expect(strapsFor(seconds)).toBe(straps);
});
