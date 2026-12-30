import { act, fireEvent, screen } from '@testing-library/react-native';
import {
  AppState,
  Linking,
  PermissionsAndroid,
  ScrollView,
} from 'react-native';
import type { PlanAnswer, RideDetails } from '../src/core/answers';
import { courseOf, placesOnRail, pointOnPath } from '../src/guide/course';
import type { TripUpdate } from '../src/guide/guideState';
import { guide } from '../src/guide/guideState';
import { navigation } from '../src/state/navigation';
import { messagesFor } from '../src/text/messages';
import type { OptionsAnswer } from '../src/trip/journeys';
import { contract } from './contracts';
import {
  CENTER,
  READY,
  STATION,
  core,
  failure,
  preparePhone,
  settle,
  start,
} from './phone';

jest.mock('../src/text/messages', () => ({
  ...jest.requireActual('../src/text/messages'),
  phoneLanguage: jest.fn(),
}));

type Example = {
  course: object;
  updates: { at: string; update: TripUpdate }[];
};
const example = contract('guide') as unknown as Example;
const updateAt = (at: string) =>
  example.updates.find(other => other.at === at)!.update;

const option = (contract<PlanAnswer>('plan').answer as OptionsAnswer)
  .journeys[0][0];
const details = [contract<RideDetails>('ride').answer];
const day = '2026-06-10';
const course = courseOf({
  option,
  details,
  from: CENTER,
  to: STATION,
  day,
  timeZone: 'America/Sao_Paulo',
});

let listening: ((text: string) => void) | undefined;
const ask = jest.spyOn(PermissionsAndroid, 'requestMultiple');

beforeEach(() => {
  preparePhone();
  ask.mockResolvedValue({} as never);
  core.onTripUpdate.mockImplementation(listener => {
    listening = listener as typeof listening;
    return { remove: jest.fn() } as never;
  });
});
afterEach(() => jest.useRealTimers());

async function openTripOver() {
  await act(async () => {
    navigation.set(current => ({
      ...current,
      from: CENTER,
      to: STATION,
      screens: [
        { name: 'start' },
        { name: 'trip', options: [option], chosen: 0, day },
      ],
    }));
  });
  await settle();
}

async function openTrip() {
  await start();
  await openTripOver();
}

async function openRunning(at: string, change: Partial<TripUpdate> = {}) {
  core.currentTrip.mockResolvedValue({
    course: JSON.stringify(course),
    update: JSON.stringify({ ...updateAt(at), ...change }),
  });
  await start();
}

const receive = (text: string) => act(async () => listening!(text));

const press = (label: string) => fireEvent.press(screen.getByText(label));

it('writes the course that Rust reads', () => {
  const written = JSON.parse(JSON.stringify(course));
  expect(written).toMatchObject({ day, timeZone: 'America/Sao_Paulo' });
  expect(Object.keys(written)).toEqual(
    expect.arrayContaining(Object.keys(example.course)),
  );
  expect(written.rides[0].stops[0].second).toBe(
    option.steps.find(step => step.step === 'ride')!.departure,
  );
});

it('explains and asks for permission before the first trip', async () => {
  core.tripReadiness.mockReturnValue({ ...READY, isAllowed: false });
  await openTrip();
  await press('Tell me when to get off');
  expect(screen.getByText(/Stay attentive/)).toBeOnTheScreen();
  expect(ask).not.toHaveBeenCalled();

  await press('Start the trip');
  await settle();
  expect(ask).toHaveBeenCalledTimes(1);
  expect(core.startTrip).not.toHaveBeenCalled();
  expect(screen.getByText(/cannot know when to tell you/)).toBeOnTheScreen();

  core.tripReadiness.mockReturnValue(READY);
  await press('Start the trip');
  await settle();
  expect(core.startTrip).toHaveBeenCalledTimes(1);
  expect(core.writeNote).toHaveBeenCalledWith('guide-notice', 'seen');
  expect(screen.getByText('Starting the trip')).toBeOnTheScreen();
});

it('starts without precise location only after saying what is lost', async () => {
  core.tripReadiness.mockReturnValue({
    ...READY,
    isPrecise: false,
    canAlert: false,
  });
  await openTrip();
  await press('Tell me when to get off');
  await press('Start the trip');
  await settle();
  expect(core.startTrip).not.toHaveBeenCalled();
  expect(screen.getByText(/follows only the timetable/)).toBeOnTheScreen();
  expect(screen.getByText(/Notifications are off/)).toBeOnTheScreen();
  await press('Start anyway');
  await settle();
  expect(core.startTrip).toHaveBeenCalledTimes(1);
});

it('starts at once when everything was already accepted', async () => {
  core.readNote.mockImplementation(name =>
    name === 'guide-notice' ? 'seen' : null,
  );
  await openTrip();
  await press('Tell me when to get off');
  await settle();
  expect(ask).not.toHaveBeenCalled();
  expect(core.startTrip).toHaveBeenCalledTimes(1);
});

it('starts one trip after two quick touches', async () => {
  core.tripReadiness.mockReturnValue({ ...READY, isAllowed: false });
  await openTrip();
  await press('Tell me when to get off');
  core.tripReadiness.mockReturnValue(READY);
  const button = screen.getByRole('button', { name: 'Start the trip' });
  await act(async () => {
    button.props.onClick();
    button.props.onClick();
  });
  await settle();
  expect(core.startTrip).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Starting the trip')).toBeOnTheScreen();
});

it('says when a trip for later can start', async () => {
  jest.setSystemTime(new Date('2026-06-10T09:00:00Z'));
  await openTrip();
  expect(screen.queryByText('Tell me when to get off')).toBeNull();
  expect(screen.getByText(/^From 07:05 on/)).toBeOnTheScreen();
});

it('does not offer the alert for a trip that is over', async () => {
  jest.setSystemTime(new Date('2026-06-10T12:00:00Z'));
  await openTrip();
  expect(screen.queryByText('Tell me when to get off')).toBeNull();
  expect(screen.queryByText(/the app can tell you/)).toBeNull();
});

it('says that starting another trip replaces the current one', async () => {
  await openRunning('riding');
  await openTripOver();
  expect(screen.getByText('Switch to this trip')).toBeOnTheScreen();
});

it('says so when the trip cannot start', async () => {
  core.readNote.mockImplementation(name =>
    name === 'guide-notice' ? 'seen' : null,
  );
  core.startTrip.mockRejectedValue(failure('unexpected'));
  await openTrip();
  await press('Tell me when to get off');
  await settle();
  expect(
    screen.getByText('Something went wrong. Try again.'),
  ).toBeOnTheScreen();
  expect(guide.get()).toBeNull();
});

it('shows again the trip that was going on', async () => {
  await openRunning('riding');
  const { stopsLeft } = updateAt('riding');
  expect(
    screen.getByText(messagesFor('en').stopsUntil(stopsLeft + 1)),
  ).toBeOnTheScreen();
  expect(screen.queryByTestId('lit-sign')).toBeNull();
});

it('continues a stopped trip after the location is allowed again', async () => {
  const listen = jest.spyOn(AppState, 'addEventListener');
  const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
  core.tripReadiness.mockReturnValue({ ...READY, isAllowed: false });
  core.currentTrip.mockResolvedValue({
    course: JSON.stringify(course),
    update: null,
  });
  await start();
  expect(screen.getByText('The trip stopped')).toBeOnTheScreen();
  expect(screen.queryByText('Starting the trip')).toBeNull();
  await press('Open settings');
  expect(openSettings).toHaveBeenCalledTimes(1);

  core.tripReadiness.mockReturnValue(READY);
  core.currentTrip.mockClear();
  await act(async () => {
    for (const [, changed] of listen.mock.calls) changed('active');
  });
  expect(core.currentTrip).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Starting the trip')).toBeOnTheScreen();
  await receive(JSON.stringify(updateAt('riding')));
  expect(screen.queryByText('Starting the trip')).toBeNull();
});

it('lights the sign when it is time to get off', async () => {
  await openRunning('getOff');
  expect(screen.getByTestId('lit-sign')).toBeOnTheScreen();
  expect(screen.getByText('Get off at the next stop')).toBeOnTheScreen();
});

it('does not say that the next stop is the right one while another comes before', async () => {
  await openRunning('getOff', { stopsLeft: 1 });
  expect(screen.getByTestId('lit-sign')).toBeOnTheScreen();
  expect(screen.getByText('Your stop is close')).toBeOnTheScreen();
  expect(screen.queryByText('Get off at the next stop')).toBeNull();
});

it('says that without GPS it follows the timetable', async () => {
  await openRunning('lost');
  expect(screen.getByText(/Without GPS\. The app/)).toBeOnTheScreen();
});

it.each([
  [{ isOffPath: true }, 'The bus left the path'],
  [{ hasPassed: true }, 'You passed your stop'],
])('offers another way after %j', async (change, text) => {
  await openRunning('riding', change);
  expect(screen.getByText(text)).toBeOnTheScreen();
  core.locate.mockResolvedValue({ ...CENTER, accuracy: 10 });
  await press('Find another way from here');
  await settle();
  expect(core.endTrip).toHaveBeenCalledTimes(1);
  expect(navigation.get().to?.name).toBe(STATION.name);
  expect(guide.get()).toBeNull();
});

it('does not count stops or promise an arrival after leaving the path', async () => {
  await openRunning('riding', { isOffPath: true });
  expect(screen.queryByText(/stops? left/)).toBeNull();
  expect(screen.queryByText(/^Next stop/)).toBeNull();
  expect(screen.queryByText(/^Expected arrival/)).toBeNull();
  expect(screen.getByText(/^Get off at/)).toBeOnTheScreen();
});

it('ends only after a confirmation', async () => {
  await openRunning('riding');
  await press('End trip');
  expect(core.endTrip).not.toHaveBeenCalled();
  await press('Continue');
  await press('End trip');
  await press('End trip');
  expect(core.endTrip).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Where to?')).toBeOnTheScreen();
});

it('leaves the trip open from the start screen', async () => {
  await openRunning('riding');
  await fireEvent.press(screen.getByLabelText('Back'));
  await press('Trip in progress');
  expect(screen.getByText('End trip')).toBeOnTheScreen();
});

it('says that the person arrived, and closes when ended elsewhere', async () => {
  await openRunning('riding');
  await receive(
    JSON.stringify({
      ...updateAt('riding'),
      isOver: true,
      events: [{ event: 'over', isArrival: true }],
    }),
  );
  expect(screen.getByText('You arrived')).toBeOnTheScreen();
  await press('Done');
  expect(core.endTrip).not.toHaveBeenCalled();
  expect(screen.getByText('Where to?')).toBeOnTheScreen();
});

it('closes the trip ended by the notification', async () => {
  await openRunning('riding');
  await receive('');
  expect(guide.get()).toBeNull();
  expect(screen.getByText('Where to?')).toBeOnTheScreen();
});

it('puts stops and bus where they are', () => {
  const at = (lon: number) => ({ lat: 0, lon });
  expect(placesOnRail([at(0), at(1), at(4)])).toEqual([0, 0.25, 1]);
  expect(placesOnRail([at(0), at(0)])).toEqual([0, 0]);
  const path: [number, number][] = [
    [0, 0],
    [1, 0],
    [4, 0],
  ];
  expect(pointOnPath(path, 0)).toEqual(at(0));
  expect(pointOnPath(path, 0.625)).toEqual(at(2.5));
  expect(pointOnPath(path, 1)).toEqual(at(4));
});

it('says that the bus left only after it leaves, not during the walk', async () => {
  const ride = option.steps.find(step => step.step === 'ride')!;
  if (ride.step !== 'ride') throw new Error('no ride');
  const walk = {
    step: 'walk' as const,
    from: null,
    to: ride.from,
    meters: 700,
    seconds: 600,
  };
  const withWalk = {
    ...option,
    departure: ride.departure - 600,
    steps: [walk, ride],
  };
  const openAt = async (second: number) => {
    const midnight = Date.parse('2026-06-10T03:00:00Z');
    jest.setSystemTime(new Date(midnight + second * 1000));
    await start();
    await act(async () => {
      navigation.set(current => ({
        ...current,
        from: CENTER,
        to: STATION,
        screens: [
          { name: 'start' },
          { name: 'trip', options: [withWalk], chosen: 0, day },
        ],
      }));
    });
    await settle();
  };
  await openAt(ride.departure - 300);
  expect(screen.queryByText(/already left/)).toBeNull();
  await settle(6 * 60 * 1000);
  expect(screen.getByText(/already left/)).toBeOnTheScreen();
});

it('keeps the trip when the location for another way comes too late', async () => {
  let answer = (_: object) => {};
  core.locate.mockReturnValue(
    new Promise(resolve => {
      answer = resolve as typeof answer;
    }) as never,
  );
  await openRunning('riding', { isOffPath: true });
  await press('Find another way from here');
  await receive(JSON.stringify(updateAt('riding')));
  await act(async () => answer({ lat: -19.9, lon: -43.9, accuracy: 10 }));
  expect(core.endTrip).not.toHaveBeenCalled();
  expect(guide.get()).not.toBeNull();
});

it('says that an estimated time is approximate during the trip', async () => {
  const [ride] = course.rides;
  const [first, ...others] = ride.stops;
  const estimated = {
    ...course,
    isArrivalEstimated: true,
    rides: [{ ...ride, stops: [{ ...first, isEstimated: true }, ...others] }],
  };
  core.currentTrip.mockResolvedValue({
    course: JSON.stringify(estimated),
    update: JSON.stringify(updateAt('start')),
  });
  await start();
  expect(screen.getByText(/^about \d\d:\d\d, at /)).toBeOnTheScreen();
  expect(screen.getByText(/^Expected arrival: about /)).toBeOnTheScreen();
});

it('brings the sign back into sight when it is time to get off', async () => {
  const scrollTo = jest
    .spyOn(
      ScrollView.prototype as never as { scrollTo: () => void },
      'scrollTo',
    )
    .mockImplementation(() => undefined);
  await openRunning('riding');
  scrollTo.mockClear();
  await receive(JSON.stringify(updateAt('getOff')));
  expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: 0 }));
});

it('ignores an update of a ride that this trip does not have', async () => {
  await openRunning('riding');
  await receive(JSON.stringify({ ...updateAt('riding'), ride: 7 }));
  expect(guide.get()?.update?.ride).toBe(0);
});
