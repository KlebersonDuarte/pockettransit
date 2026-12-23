import {
  formatDistance,
  formatMinutes,
  languageOf,
  messagesFor,
} from '../src/text/messages';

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
});

it.each([
  [1, '1'],
  [89, '1'],
  [91, '2'],
  [1555, '26'],
])('writes %d seconds as %s minutes', (seconds, text) => {
  expect(formatMinutes(seconds)).toBe(text);
});

it('says one minute in the singular', () => {
  expect(messagesFor('pt').walk('40 m', '1')).toBe(
    '40 m a pé, cerca de 1 minuto',
  );
  expect(messagesFor('en').walk('40 m', '1')).toBe(
    '40 m on foot, about 1 minute',
  );
});
