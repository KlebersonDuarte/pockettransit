import {
  formatDate,
  formatDay,
  formatDistance,
  formatDuration,
  formatSize,
  formatTime,
} from '../src/text/format';
import { languageOf, messagesFor } from '../src/text/messages';

const pt = messagesFor('pt');
const en = messagesFor('en');

it.each([
  ['pt-BR', 'pt'],
  ['pt-PT', 'pt'],
  ['PT', 'pt'],
  ['en-US', 'en'],
  ['es-AR', 'en'],
  ['', 'en'],
])('uses the language of %s', (locale, language) => {
  expect(languageOf(locale)).toBe(language);
});

it.each([
  [4, '10 m'],
  [444, '440 m'],
  [994, '990 m'],
  [996, '1.0 km'],
  [1865, '1.9 km'],
])('writes %d meters as %s', (meters, text) => {
  expect(formatDistance(meters, 'en')).toBe(text);
});

it('uses a decimal comma in Portuguese', () => {
  expect(formatDistance(1865, 'pt')).toBe('1,9 km');
  expect(formatSize(12_894_215, 'pt')).toBe('12,3 MB');
  expect(formatSize(10, 'pt')).toBe('0,1 MB');
});

it.each([
  [1, '1 min'],
  [89, '1 min'],
  [91, '2 min'],
  [3570, '1 h'],
  [3661, '1 h 1 min'],
  [7199, '2 h'],
])('writes %d seconds as %s', (seconds, text) => {
  expect(formatDuration(seconds, en)).toBe(text);
});

it('names the day of a time after midnight', () => {
  const today = '2026-12-31';
  expect(formatTime(86_340, today, today, pt)).toBe('23:59');
  expect(formatTime(86_400, today, today, pt)).toBe('00:00 amanhã');
  expect(formatTime(-60, '2027-01-01', today, pt)).toBe('23:59');
  expect(formatTime(-60, today, today, pt)).toBe('23:59 ontem');
  expect(formatDay('2027-01-02', today, pt)).toBe('sáb 2');
});

it('does not repeat a day that the person already sees', () => {
  const today = '2026-12-31';
  const seen = '2027-01-02';
  expect(formatTime(60, seen, today, pt, seen)).toBe('00:01');
  expect(formatTime(86_460, seen, today, pt, seen)).toBe('00:01 dom 3');
  expect(formatTime(-60, '2027-01-01', today, pt, seen)).toBe('23:59 hoje');
});

it('writes dates in the order of each language', () => {
  expect(formatDate('2026-12-24', 'pt')).toBe('24/12/2026');
  expect(formatDate('2026-12-24', 'en')).toBe('12/24/2026');
});

it('says the same things in both languages', () => {
  expect(Object.keys(pt).sort()).toEqual(Object.keys(en).sort());
  expect(pt.weekdays).toHaveLength(7);
});
