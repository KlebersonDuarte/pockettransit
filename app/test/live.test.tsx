import { act, fireEvent, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';
import type { ApproachingBus, PlanAnswer } from '../src/core/answers';
import { approachOf, placeOf } from '../src/live/ComingBuses';
import { growingWait } from '../src/live/liveSource';
import type { ComingBus } from '../src/live/useComing';
import { go, planBetween } from '../src/state/navigation';
import { messagesFor } from '../src/text/messages';
import { contract } from './contracts';
import { FakeServer } from './fakeServer';
import {
  CENTER,
  STATION,
  answers,
  asked,
  core,
  preparePhone,
  settle,
  start,
} from './phone';

jest.mock('../src/text/messages', () => ({
  ...jest.requireActual('../src/text/messages'),
  phoneLanguage: jest.fn(),
}));

// The server is in 2026-06-10, 07:46:40 in the city.
const NOW = Date.parse('2026-06-10T10:46:40Z') / 1000;

const bus = (vehicle: string, age = 40) => ({
  vehicle,
  trip: 'slow',
  lat: -19.9,
  lon: -43.897,
  at: NOW - age,
});

let changePhone: (state: string) => void;

beforeEach(() => {
  preparePhone();
  const listeners = new Set<(state: string) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _: string,
    listener: (state: string) => void,
  ) => {
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  }) as never);
  changePhone = state => listeners.forEach(listener => listener(state));
  answers.coming = [
    { vehicle: '21302', stopsAway: 3, meters: 732, isWaiting: false },
  ] satisfies ApproachingBus[];
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function openTrip() {
  await start();
  await act(async () => planBetween(CENTER, STATION));
  await settle();
  const { journeys } =
    contract<Extract<PlanAnswer, { result: 'options' }>>('plan').answer;
  await act(async () =>
    go({ name: 'trip', options: journeys[0], chosen: 0, day: '2026-06-10' }),
  );
  await settle(10);
}

const say = async (event: string, content: object) => {
  await act(async () => FakeServer.say('10', event, content));
  await settle();
};
const see = (vehicles = [bus('21302')], now = NOW) =>
  say('snapshot', { vehicles, now, status: 'fresh', readAt: now });

const onMap = () =>
  screen.queryAllByTestId('live-bus', { includeHiddenElements: true });

const fixedSigns = () =>
  screen.queryAllByTestId('line-sign', { includeHiddenElements: true }).length;

describe('live buses', () => {
  it('takes the place of the fixed sign of the line on the map', async () => {
    await openTrip();
    expect(fixedSigns()).toBeGreaterThan(0);
    await see();
    expect(fixedSigns()).toBe(0);
    await see([]);
    expect(fixedSigns()).toBeGreaterThan(0);
  });

  it('shows how far the bus is, on the trip and on the map', async () => {
    await openTrip();
    expect(FakeServer.current?.address).toBe(
      'ws://127.0.0.1:4080/live/websocket?vsn=2.0.0',
    );
    expect(FakeServer.current?.joined).toEqual(['line:vila:10']);
    await see();
    expect(
      screen.getByLabelText('2 stops before yours, 40 s ago'),
    ).toBeOnTheScreen();
    expect(screen.getByText(/do not change the calculated/)).toBeOnTheScreen();
    expect(onMap()).toHaveLength(1);
    expect(asked('coming')).toEqual([
      {
        ask: 'coming',
        pattern: 1,
        board: 0,
        leave: 3,
        buses: [
          {
            vehicle: '21302',
            trip: 'slow',
            lat: -19.9,
            lon: -43.897,
            second: 7 * 3600 + 46 * 60,
          },
        ],
      },
    ]);
  });

  it('counts the age by the clock of the server', async () => {
    jest.setSystemTime(new Date('2026-06-10T10:52:00Z'));
    await openTrip();
    await see();
    expect(screen.getByText('40 s ago')).toBeOnTheScreen();
    expect(screen.getByRole('alert')).toHaveTextContent(/5 min ahead/);
    jest.setSystemTime(new Date('2026-06-10T10:20:00Z'));
    await settle(30_000);
    expect(screen.getByText('1 min ago')).toBeOnTheScreen();
  });

  it('removes a bus after five minutes, even without the server', async () => {
    await openTrip();
    await see();
    FakeServer.isUp = false;
    await act(async () => FakeServer.current?.end());
    await settle(250_000);
    expect(screen.getByText('4 min ago')).toBeOnTheScreen();
    await settle(11_000);
    expect(screen.queryByText(/min ago/)).toBeNull();
    expect(onMap()).toHaveLength(0);
    expect(screen.queryByText(/do not change/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['10:48:30', null],
    ['10:42:40', /4 min behind/],
  ])('compares the clock of the phone at %s', async (time, warning) => {
    jest.setSystemTime(new Date(`2026-06-10T${time}Z`));
    await openTrip();
    await see([]);
    const alert = screen.queryByRole('alert');
    if (warning) expect(alert).toHaveTextContent(warning);
    else expect(alert).toBeNull();
  });

  it('receives new positions and removals', async () => {
    await openTrip();
    await see([bus('21302'), bus('21303')]);
    await say('changes', {
      vehicles: [bus('21302', -30)],
      removed: ['21303'],
      now: NOW + 40,
    });
    const last = asked('coming').at(-1);
    expect(last.buses.map((b: { vehicle: string }) => b.vehicle)).toEqual([
      '21302',
    ]);
    expect(screen.getByText('10 s ago')).toBeOnTheScreen();
    answers.coming = [];
    await say('changes', { vehicles: [], removed: ['21302'], now: NOW + 60 });
    expect(onMap()).toHaveLength(0);
  });

  it('ignores messages in a form that it does not know', async () => {
    await openTrip();
    await say('snapshot', { now: NOW, vehicles: [bus('21302')] });
    expect(screen.getByText('2 stops before yours')).toBeOnTheScreen();
    for (const content of [
      {},
      { now: NOW, buses: [] },
      { now: 'later', vehicles: [] },
      { now: NOW, vehicles: [null] },
      { now: NOW, vehicles: [], removed: '21302' },
    ]) {
      await say('changes', content);
      expect(screen.getByText('2 stops before yours')).toBeOnTheScreen();
    }
  });

  it('looks at one bus and returns to the whole trip', async () => {
    await openTrip();
    await see();
    const row = () => screen.getByLabelText(/2 stops before yours/);
    expect(row()).not.toBeSelected();
    await fireEvent.press(row());
    expect(row()).toBeSelected();
    await fireEvent.press(row());
    expect(row()).not.toBeSelected();
  });

  it('disconnects in the background and joins again', async () => {
    await openTrip();
    await see();
    await act(async () => changePhone('background'));
    await settle(1_000);
    expect(FakeServer.current).toBeUndefined();
    expect(onMap()).toHaveLength(0);
    await settle(600_000);
    expect(FakeServer.connections).toHaveLength(1);
    await act(async () => changePhone('active'));
    await settle(10);
    expect(FakeServer.current?.joined).toEqual(['line:vila:10']);
  });

  it('returns after the server restarts, with increasing waits', async () => {
    await openTrip();
    FakeServer.isUp = false;
    await act(async () => FakeServer.current?.end());
    await settle(10 * 60_000);
    const tries = FakeServer.connections.length;
    expect(tries).toBeGreaterThan(8);
    expect(tries).toBeLessThan(30);
    FakeServer.isUp = true;
    await settle(61_000);
    await see();
    expect(onMap()).toHaveLength(1);
  });

  it('gives up on a city without live buses', async () => {
    FakeServer.refuses = 'city_not_found';
    const send = jest.spyOn(FakeServer.prototype, 'send');
    await openTrip();
    await settle(90_000);
    const joins = send.mock.calls.filter(([text]) => text.includes('phx_join'));
    expect(joins).toHaveLength(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not connect before the trip is open', async () => {
    await start();
    await act(async () => planBetween(CENTER, STATION));
    await settle(100);
    expect(FakeServer.connections).toHaveLength(0);
  });

  it.each([
    ['tomorrow', '2026-06-09T10:46:40Z'],
    ['in more than an hour', '2026-06-10T10:04:00Z'],
    ['over', '2026-06-10T11:20:00Z'],
  ])('does not connect for a trip %s', async (_, time) => {
    jest.setSystemTime(new Date(time));
    await openTrip();
    expect(FakeServer.connections).toHaveLength(0);
  });

  it('works without a server address and without an answer', async () => {
    core.serverAddress.mockReturnValue('');
    await openTrip();
    expect(FakeServer.connections).toHaveLength(0);
    expect(screen.getByText('Tell me when to get off')).toBeOnTheScreen();
  });

  it('keeps the trip when the calculation of a bus fails', async () => {
    answers.coming = new Error('wrong question');
    await openTrip();
    await see();
    expect(onMap()).toHaveLength(0);
    expect(screen.getByText('Tell me when to get off')).toBeOnTheScreen();
  });
});

describe('approach', () => {
  const at = (stopsAway: number, meters: number, isWaiting = false) =>
    ({ stopsAway, meters, isWaiting } as ComingBus);
  const en = messagesFor('en');

  it.each([
    [at(0, 0, true), 'Still at the first stop of the line'],
    [at(1, 20), 'At your stop'],
    [at(1, 300), 'Your stop is the next one'],
    [at(2, 700), '1 stop before yours'],
    [at(12, 4_000), '11 stops before yours'],
  ])('says where the bus is: %#', (found, text) => {
    expect(placeOf(found, en)).toBe(text);
  });

  it('only advances on the line when the bus advances', () => {
    const places = [
      at(40, 9_000),
      at(8, 3_000),
      at(3, 900),
      at(1, 300),
      at(1, 10),
    ].map(approachOf);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect([places[0], places[4]]).toEqual([0, 1]);
  });

  it('waits longer after each try, never more than a minute', () => {
    for (let tries = 1; tries < 50; tries++) {
      const longest = Math.min(60_000, 2_000 * 2 ** (tries - 1));
      const wait = growingWait(tries);
      expect(wait).toBeGreaterThanOrEqual(longest / 2);
      expect(wait).toBeLessThanOrEqual(longest);
    }
  });
});
