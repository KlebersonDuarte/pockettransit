import { act, fireEvent, screen } from '@testing-library/react-native';
import { PermissionsAndroid } from 'react-native';
import { favorites } from '../src/favorites/favorites';
import { goBack, navigation } from '../src/state/navigation';
import { middle } from './mapMiddle';
import {
  STATION,
  answers,
  asked,
  core,
  failure,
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

describe('search', () => {
  beforeEach(async () => {
    await start();
    await fireEvent.press(screen.getByText('Where to?'));
  });
  const type = (text: string) =>
    fireEvent.changeText(screen.getByLabelText('Where to?'), text);

  it('ignores a late answer of an older text', async () => {
    const waiting: ((text: string) => void)[] = [];
    core.ask.mockImplementation(
      () => new Promise(resolve => waiting.push(resolve)),
    );
    const place = (name: string) =>
      JSON.stringify([
        {
          name,
          kind: 'street',
          neighbourhood: null,
          stop: null,
          lat: 1,
          lon: 1,
        },
      ]);
    await type('a');
    await settle(200);
    await type('ab');
    await settle(200);
    await act(async () => waiting[1](place('New')));
    await act(async () => waiting[0](place('Old')));
    expect(screen.getByText('New')).toBeOnTheScreen();
    expect(screen.queryByText('Old')).toBeNull();
  });

  it('asks once for fast typing and never for spaces', async () => {
    for (const text of ['f', 'fl', 'flo', 'flor']) await type(text);
    await settle(200);
    expect(asked('find').map(({ text }) => text)).toEqual(['flor']);
    await type('   ');
    await settle(200);
    expect(asked('find')).toHaveLength(1);
    expect(screen.getByText('Choose on the map')).toBeOnTheScreen();
  });

  it('suggests what to do when nothing is found', async () => {
    answers.find = [];
    await type('🚌');
    await settle(200);
    expect(screen.getByText(/Nothing found for “🚌”/)).toBeOnTheScreen();
  });

  it('uses the place under the pin while the map still glides', async () => {
    await fireEvent.press(screen.getByText('Choose on the map'));
    await settle();
    const before = middle.current;
    middle.current = [-43.91, -19.91];
    await fireEvent.press(screen.getByText('Use this point'));
    await settle();
    middle.current = before;
    expect(navigation.get().to).toMatchObject({ lat: -19.91, lon: -43.91 });
  });

  it('forgets the point when the person goes back before the answer', async () => {
    await fireEvent.press(screen.getByText('Choose on the map'));
    await settle();
    let answer = (_: string) => {};
    core.ask.mockReturnValueOnce(
      new Promise(resolve => {
        answer = resolve;
      }) as never,
    );
    const pressing = fireEvent.press(screen.getByText('Use this point'));
    goBack();
    answer('null');
    await pressing;
    await settle();
    expect(navigation.get().to).toBeNull();
    expect(core.ask).toHaveBeenCalled();
  });

  it('uses the middle of the map', async () => {
    await fireEvent.press(screen.getByText('Choose on the map'));
    await settle();
    expect(screen.getByText('Near Praça Central, 10')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Use this point'));
    await settle();
    expect(navigation.get().to).toEqual({
      name: 'Near Praça Central, 10',
      lat: -19.93,
      lon: -43.94,
    });
  });
});

describe('location', () => {
  const granted = PermissionsAndroid.RESULTS.GRANTED;
  const blocked = PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;
  const answer = (result: typeof granted | typeof blocked) =>
    jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      'android.permission.ACCESS_FINE_LOCATION': result,
      'android.permission.ACCESS_COARSE_LOCATION': result,
    } as never);

  beforeEach(async () => {
    await start();
    await act(async () =>
      navigation.set(current => ({
        ...current,
        to: STATION,
        screens: [{ name: 'start' }, { name: 'search', field: 'from' }],
      })),
    );
  });

  it('starts the trip from where the person is', async () => {
    answer(granted);
    core.locate.mockResolvedValue({ lat: -19.95, lon: -43.95, accuracy: 20 });
    await fireEvent.press(screen.getByText('My location'));
    await settle();
    expect(asked('plan')[0].from).toEqual({ lat: -19.95, lon: -43.95 });
  });

  it('opens the settings when the permission is blocked', async () => {
    answer(blocked);
    core.locate.mockRejectedValue(failure('location_denied'));
    await fireEvent.press(screen.getByText('My location'));
    await settle();
    expect(screen.getByText(/Without permission/)).toBeOnTheScreen();
    expect(screen.getByText('Open settings')).toBeOnTheScreen();
  });

  it.each(['location_off', 'location_timeout'])('explains %s', async code => {
    answer(granted);
    core.locate.mockRejectedValue(failure(code));
    await fireEvent.press(screen.getByText('My location'));
    await settle();
    expect(screen.getByRole('alert')).toBeOnTheScreen();
    expect(screen.queryByText('Open settings')).toBeNull();
  });

  it('saves the place nearby instead of "My location"', async () => {
    navigation.reset();
    await act(async () => {
      navigation.set(current => ({
        ...current,
        screens: [{ name: 'start' }, { name: 'search', field: 'home' }],
      }));
    });
    answer(granted);
    core.locate.mockResolvedValue({ lat: -19.95, lon: -43.95, accuracy: 20 });
    await fireEvent.press(screen.getByText('My location'));
    await settle();
    expect(favorites.get().home?.name).toBe('Near Praça Central, 10');
  });
});
