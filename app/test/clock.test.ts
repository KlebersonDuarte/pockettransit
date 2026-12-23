import {
  cityMoment,
  clockTime,
  daysBetween,
  plusDays,
  secondsBetween,
  weekdayOf,
} from '../src/core/clock';

const SAO_PAULO = 'America/Sao_Paulo';

it.each([
  ['2026-12-24T02:59:59Z', '2026-12-23', 86_399],
  ['2026-12-24T03:00:00Z', '2026-12-24', 0],
  ['2027-01-01T02:00:00Z', '2026-12-31', 82_800],
])('reads %s with the time of the city', (now, day, second) => {
  expect(cityMoment(SAO_PAULO, new Date(now))).toEqual({ day, second });
});

it('ignores the time zone of the phone', () => {
  const now = new Date('2026-06-10T10:46:40Z');
  expect(cityMoment('Asia/Tokyo', now).day).toBe('2026-06-10');
  expect(cityMoment(SAO_PAULO, now)).toEqual({
    day: '2026-06-10',
    second: 28_000,
  });
});

it('counts days over months and years', () => {
  expect(plusDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(plusDays('2028-03-01', -1)).toBe('2028-02-29');
  expect(daysBetween('2026-12-23', '2027-01-02')).toBe(10);
  expect(weekdayOf('2026-12-25')).toBe(5);
  expect(
    secondsBetween(
      { day: '2026-12-31', second: 86_000 },
      { day: '2027-01-01', second: 100 },
    ),
  ).toBe(500);
});

it('writes a second of any day', () => {
  expect(clockTime(0)).toBe('00:00');
  expect(clockTime(91_800)).toBe('01:30');
  expect(clockTime(-60)).toBe('23:59');
});
