import { act, fireEvent, screen } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import type { Departures } from '../src/core/answers';
import { favorites } from '../src/favorites/favorites';
import { go } from '../src/state/navigation';
import { phoneLanguage } from '../src/text/messages';
import { contract } from './contracts';
import {
  CENTER,
  answers,
  asked,
  core,
  settle,
  start,
  preparePhone,
} from './phone';

jest.mock('../src/text/messages', () => ({
  ...jest.requireActual('../src/text/messages'),
  phoneLanguage: jest.fn(),
}));

beforeEach(preparePhone);
afterEach(() => jest.useRealTimers());

it('speaks Portuguese on a phone in Portuguese', async () => {
  jest.mocked(phoneLanguage).mockReturnValue('pt');
  await start();
  expect(screen.getByText('Para onde?')).toBeOnTheScreen();
});

it('finds a trip and shows it step by step', async () => {
  await start();
  await fireEvent.press(screen.getByText('Where to?'));
  await fireEvent.changeText(screen.getByLabelText('Where to?'), 'flores 20');
  await settle(200);
  await fireEvent.press(screen.getByText('Rua das Flores, 20'));

  await fireEvent.changeText(
    screen.getByLabelText('Where do you leave from?'),
    'flores',
  );
  answers.find = [{ ...CENTER, kind: 'stop', neighbourhood: null, stop: 3 }];
  await settle(200);
  await fireEvent.press(screen.getByText('Praça Central, 10'));
  await settle();

  expect(asked('plan')[0]).toMatchObject({
    from: { lat: -19.9, lon: -43.9 },
    to: { lat: -19.9, lon: -43.898 },
    moment: { day: '2026-06-10', second: 28_000 },
    when: 'leaveAfter',
  });
  await fireEvent.press(screen.getByLabelText(/^7 min.*08:05 to 08:12/));
  await settle(1500);
  expect(screen.getByText('towards Estação')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('2 stops between'));
  expect(screen.getByText('Escola')).toBeOnTheScreen();
  expect(screen.getByText('~08:08')).toBeOnTheScreen();
  expect(screen.getByLabelText('about 08:08')).toBeOnTheScreen();
  expect(screen.getByText(/marked with ~/)).toBeOnTheScreen();
});

it('shows the next buses of a stop touched on the map', async () => {
  await start();
  await fireEvent(
    screen.getByTestId('stops', { includeHiddenElements: true }),
    'press',
    {
      nativeEvent: { features: [{ properties: { stop: 2 } }] },
    },
  );
  await settle();
  expect(screen.getByText('Mirante')).toBeOnTheScreen();
  expect(screen.getByText('~07:15 tomorrow')).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Save this stop'));
  expect(favorites.get().places[0].name).toBe('Mirante');
});

it('says when the buses of a stop follow another kind of day', async () => {
  jest.setSystemTime(new Date('2026-12-25T10:46:40Z'));
  answers.departures = contract<Departures>('departures-holiday').answer;
  await start();
  await act(async () => go({ name: 'stop', stop: 2 }));
  await settle();
  expect(screen.getByText(/Today is a holiday/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Use weekday times'));
  await settle();
  expect(asked('departures').at(-1).holiday).toBe('weekday');
});

it('goes back one step at a time with the button of the phone', async () => {
  const listen = jest.spyOn(BackHandler, 'addEventListener');
  await start();
  const press = listen.mock.lastCall![1] as () => boolean;
  await fireEvent.press(screen.getByLabelText('About the app and the data'));
  expect(screen.getByText('Prefeitura, CC BY 4.0')).toBeOnTheScreen();
  let isHandled = false;
  await act(async () => {
    isHandled = press();
  });
  expect(isHandled).toBe(true);
  expect(screen.queryByText('Prefeitura, CC BY 4.0')).toBeNull();
  expect(press()).toBe(false);
});

it('asks before deleting the favorites', async () => {
  core.readNote.mockReturnValue(
    JSON.stringify({ version: 1, home: CENTER, places: [], trips: [] }),
  );
  await start();
  await fireEvent.press(screen.getByLabelText('About the app and the data'));
  await fireEvent.press(screen.getByText('Delete favorites'));
  expect(favorites.get().home).not.toBeNull();
  await fireEvent.press(screen.getByText('Delete'));
  expect(favorites.get().home).toBeNull();
  expect(core.writeNote).toHaveBeenLastCalledWith('favorites', null);
});
