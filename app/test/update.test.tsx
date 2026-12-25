import { act, fireEvent, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';
import type { TripOption } from '../src/core/answers';
import { guide } from '../src/guide/guideState';
import { go, navigation, planBetween } from '../src/state/navigation';
import { plan } from '../src/trip/plan';
import {
  answers,
  asked,
  CENTER,
  core,
  failure,
  offer,
  open,
  preparePhone,
  settle,
  start,
  STATION,
} from './phone';

jest.mock('../src/text/messages', () => ({
  ...jest.requireActual('../src/text/messages'),
  phoneLanguage: jest.fn(),
}));

const newer = { ...offer, receivedBytes: 6 * 1024 * 1024, isUpdate: true };
const changed = { ...open, mapPath: '/new-map' };

let wake = () => {};

beforeEach(() => {
  preparePhone();
  core.offerCity.mockResolvedValue(newer);
  core.downloadCity.mockResolvedValue(changed);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    const before = wake;
    wake = () => {
      before();
      listener('active');
    };
    return { remove: jest.fn() } as never;
  });
});
afterEach(() => {
  wake = () => {};
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const press = async (text: string | RegExp) => {
  await fireEvent.press(screen.getByText(text));
  await settle();
};

it('says nothing when the city is current or the server is away', async () => {
  core.offerCity.mockResolvedValue(offer);
  await start();
  expect(screen.queryByText('New timetable')).toBeNull();
  expect(core.offerCity).toHaveBeenCalledTimes(1);
});

it('says nothing without internet and tries again on return', async () => {
  core.offerCity.mockRejectedValueOnce(failure('offline'));
  await start();
  expect(screen.queryByText('New timetable')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  await act(async () => wake());
  expect(screen.getByText('New timetable')).toBeOnTheScreen();
});

it('does not ask the server again and again', async () => {
  await start();
  await act(async () => wake());
  await act(async () => wake());
  expect(core.offerCity).toHaveBeenCalledTimes(1);
  await settle(6 * 60 * 60 * 1000);
  await act(async () => wake());
  expect(core.offerCity).toHaveBeenCalledTimes(2);
});

it('installs the new timetable with one download', async () => {
  let finish = (_: typeof open) => {};
  core.downloadCity.mockReturnValue(
    new Promise(resolve => {
      finish = resolve;
    }),
  );
  await start();
  expect(screen.getByText('Download 4.0 MB')).toBeOnTheScreen();
  const row = screen.getByText('New timetable');
  await fireEvent.press(row);
  await fireEvent.press(row).catch(() => undefined);
  await settle();
  await act(async () => core.onDownloadProgress.mock.lastCall![0](42));
  expect(screen.getByText('42% downloaded')).toBeOnTheScreen();
  expect(screen.getByText('Where to?')).toBeOnTheScreen();

  await act(async () => finish(changed));
  await settle();
  expect(core.downloadCity).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Timetable updated.')).toBeOnTheScreen();
  expect(screen.queryByText('New timetable')).toBeNull();
});

it('leaves the screens whose trips have other numbers now', async () => {
  await start();
  let finish = (_: typeof open) => {};
  core.downloadCity.mockReturnValue(
    new Promise(resolve => {
      finish = resolve;
    }),
  );
  await press('New timetable');
  await act(async () => planBetween(CENTER, STATION));
  await settle();
  const before = asked('plan').length;
  const { journeys } = answers.plan as { journeys: TripOption[][] };
  await act(async () =>
    go({ name: 'trip', options: journeys[0], chosen: 0, day: '2026-06-10' }),
  );
  await settle();
  await act(async () => finish(changed));
  await settle();
  expect(navigation.get().screens.map(({ name }) => name)).toEqual([
    'start',
    'ways',
  ]);
  expect(asked('plan').length).toBe(before + 1);
  expect(plan.get()?.answer).not.toBeNull();
});

it('asks again when the phone moved to mobile data', async () => {
  await start();
  core.offerCity.mockResolvedValue({ ...newer, isMetered: true });
  await press('New timetable');
  expect(core.downloadCity).not.toHaveBeenCalled();
  await press('Use mobile data for 4.0 MB');
  expect(core.downloadCity).toHaveBeenCalledTimes(1);
});

it.each([
  ['untrusted', /could not be confirmed/],
  ['trip_running', /after the trip/],
  ['damaged', /damaged/],
  ['storage_full', /not enough space/],
  ['cancelled', /Paused/],
])('keeps the city and explains %s', async (code, reason) => {
  core.downloadCity.mockRejectedValue(failure(code));
  await start();
  await press('New timetable');
  expect(screen.getByText(reason)).toBeOnTheScreen();
  expect(screen.getByText('Where to?')).toBeOnTheScreen();
  expect(screen.getByText('New timetable')).toBeOnTheScreen();
});

it('keeps the offer when the connection falls in the middle', async () => {
  await start();
  core.offerCity.mockRejectedValue(failure('offline'));
  await press('New timetable');
  expect(screen.getByText(/did not answer/)).toBeOnTheScreen();
  expect(screen.getByText('Download 4.0 MB')).toBeOnTheScreen();
});

it('says when the timetable already ended', async () => {
  jest.setSystemTime(new Date('2027-01-02T12:00:00Z'));
  await start();
  expect(screen.getByText(/Your timetable ended/)).toBeOnTheScreen();
});

it('says when everything was already downloaded', async () => {
  core.offerCity.mockResolvedValue({
    ...newer,
    receivedBytes: 10 * 1024 * 1024,
  });
  await start();
  expect(screen.getByText(/Already downloaded/)).toBeOnTheScreen();
});

it('explains a timetable made for a newer app', async () => {
  core.offerCity.mockRejectedValue(failure('newer_version'));
  await start();
  expect(screen.getByText(/newer version of the app/)).toBeOnTheScreen();
  expect(screen.getByText('Where to?')).toBeOnTheScreen();
});

it('does not offer it during a trip', async () => {
  await start();
  await act(async () =>
    guide.set({
      course: { destination: STATION, rides: [] } as never,
      update: null,
      hasArrived: false,
    }),
  );
  expect(screen.queryByText('New timetable')).toBeNull();
  expect(screen.getByText('Trip in progress')).toBeOnTheScreen();
});
