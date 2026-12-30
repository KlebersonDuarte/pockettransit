import { act, fireEvent, screen } from '@testing-library/react-native';
import type { PlanAnswer } from '../src/core/answers';
import { go, goBack, navigation, planBetween } from '../src/state/navigation';
import type { OptionsAnswer } from '../src/trip/journeys';
import { contract } from './contracts';
import {
  CENTER,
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

describe('ways', () => {
  const search = async () => {
    await act(async () => planBetween(CENTER, STATION));
    await settle();
  };

  it.each([
    ['plan-walk', /on foot is faster/, 'Change the destination'],
    ['plan-outside', /destination is outside/, 'Change the destination'],
  ])('explains %s', async (name, text, action) => {
    answers.plan = contract<PlanAnswer>(name).answer;
    await start();
    await search();
    expect(screen.getByText(text)).toBeOnTheScreen();
    expect(screen.getByText(action)).toBeOnTheScreen();
  });

  it.each([
    'originOutsideCity',
    'noStopNearOrigin',
    'noStopNearDestination',
    'noService',
    'cancelled',
  ])('has a message for %s', async reason => {
    answers.plan = { result: 'none', reason, walk: null };
    await start();
    await search();
    expect(screen.getByRole('alert')).toBeOnTheScreen();
  });

  it('does not calculate a trip to the same place', async () => {
    await start();
    await act(async () => planBetween(CENTER, { ...CENTER, name: 'Aqui' }));
    await settle();
    expect(screen.getByText(/are the same place/)).toBeOnTheScreen();
    expect(asked('plan')).toHaveLength(0);
  });

  it('changes the timetable of a holiday', async () => {
    jest.setSystemTime(new Date('2026-12-24T23:00:00Z'));
    answers.plan = contract<PlanAnswer>('plan-holiday').answer;
    await start();
    await search();
    expect(screen.getByText(/Tomorrow is a holiday/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Use weekday times'));
    await settle();
    expect(asked('plan').map(({ holiday }) => holiday)).toEqual([
      'sunday',
      'weekday',
    ]);
  });

  it('removes a bus that left and calculates again', async () => {
    await start();
    await search();
    expect(screen.getByLabelText(/08:05 to/)).toBeOnTheScreen();
    await settle(20 * 60 * 1000);
    expect(screen.queryByLabelText(/08:05 to/)).toBeNull();
    expect(screen.getByLabelText(/09:00 to/)).toBeOnTheScreen();
    expect(asked('plan').length).toBeGreaterThan(1);
  });

  it('finds the person again before calculating an old plan', async () => {
    const elsewhere = { lat: -19.93, lon: -43.95, accuracy: 10 };
    core.locate.mockResolvedValue(elsewhere);
    await start();
    await act(async () =>
      planBetween({ ...CENTER, name: 'My location', isHere: true }, STATION),
    );
    await settle();
    expect(core.locate).not.toHaveBeenCalled();
    await settle(3 * 60 * 1000);
    expect(asked('plan').at(-1).from).toMatchObject({
      lat: elsewhere.lat,
      lon: elsewhere.lon,
    });
    expect(navigation.get().from?.isHere).toBe(true);
  });

  it('stops saying "my location" when the phone does not know it', async () => {
    core.locate.mockRejectedValue(failure('location_off'));
    await start();
    await act(async () =>
      planBetween({ ...CENTER, name: 'My location', isHere: true }, STATION),
    );
    await settle(3 * 60 * 1000);
    expect(screen.queryByText('My location')).toBeNull();
    expect(asked('plan')).toHaveLength(2);
  });

  const lateLocation = async () => {
    let answer = (_: object) => {};
    core.locate.mockReturnValue(
      new Promise(resolve => {
        answer = resolve as typeof answer;
      }) as never,
    );
    await start();
    await act(async () =>
      planBetween({ ...CENTER, name: 'My location', isHere: true }, STATION),
    );
    await settle();
    return (place: object) =>
      act(async () => answer({ ...place, accuracy: 10 }));
  };

  it('does not say that the bus left while it looks for the person', async () => {
    const answer = await lateLocation();
    const before = asked('plan').length;
    await settle(3 * 60 * 60 * 1000);
    expect(core.locate).toHaveBeenCalledTimes(1);
    expect(asked('plan').length).toBeGreaterThan(before);
    await answer(CENTER);
  });

  it('reads the location only while the person looks at the ways', async () => {
    const answer = await lateLocation();
    await act(async () => go({ name: 'time' }));
    await settle(5 * 60 * 1000);
    expect(core.locate).not.toHaveBeenCalled();
    await act(async () => goBack());
    await settle();
    expect(core.locate).toHaveBeenCalledTimes(1);
    await answer(CENTER);
  });

  it('keeps the new search when the location comes late', async () => {
    const answer = await lateLocation();
    await settle(3 * 60 * 1000);
    await fireEvent.press(screen.getByText('Leaving now'));
    await fireEvent.press(screen.getByText('Leave at'));
    await fireEvent.press(screen.getByText('Show the ways'));
    await settle();
    const before = asked('plan').length;
    await answer({ lat: CENTER.lat, lon: CENTER.lon });
    await settle();
    expect(asked('plan')).toHaveLength(before);
  });

  it('does not change the search that the person left', async () => {
    let answer = (_: object) => {};
    core.locate.mockReturnValue(
      new Promise(resolve => {
        answer = resolve as typeof answer;
      }) as never,
    );
    await start();
    await act(async () =>
      planBetween({ ...CENTER, name: 'My location', isHere: true }, STATION),
    );
    await settle(3 * 60 * 1000);
    await act(async () => goBack());
    await act(async () => answer({ lat: -19.93, lon: -43.95, accuracy: 10 }));
    expect(navigation.get().from).toBeNull();
  });

  it('chooses today again when the chosen day is over', async () => {
    await start();
    await search();
    await fireEvent.press(screen.getByText('Leaving now'));
    await fireEvent.press(screen.getByText('Leave at'));
    await fireEvent.press(screen.getByText('Show the ways'));
    await settle();
    await settle(24 * 60 * 60 * 1000);
    await fireEvent.press(screen.getByText(/^Leaving yesterday/));
    await fireEvent.press(screen.getByText('Show the ways'));
    await settle();
    expect(asked('plan').at(-1).moment.day).toBe('2026-06-11');
  });

  it('marks only the time that is approximate', async () => {
    const answer = contract<PlanAnswer>('plan').answer as OptionsAnswer;
    const [option] = answer.journeys[0];
    const withMarks = (departure: boolean, arrival: boolean) => ({
      ...option,
      steps: option.steps.map(step =>
        step.step === 'ride'
          ? {
              ...step,
              isDepartureEstimated: departure,
              isArrivalEstimated: arrival,
            }
          : step,
      ),
    });
    answers.plan = {
      ...answer,
      journeys: [[withMarks(false, true), withMarks(true, false)]],
    };
    await start();
    await search();
    expect(
      screen.getByLabelText(/^[^~]* to about \d\d:\d\d/),
    ).toBeOnTheScreen();
    expect(screen.getByText(/^\d\d:\d\d to ~\d\d:\d\d$/)).toBeOnTheScreen();
    expect(screen.getByText(/then ~\d\d:\d\d/i)).toBeOnTheScreen();
  });

  it('offers another try after a failure', async () => {
    answers.plan = failure('unexpected');
    await start();
    await search();
    answers.plan = contract<PlanAnswer>('plan').answer;
    await fireEvent.press(screen.getByText('Try again'));
    await settle();
    expect(screen.getByLabelText(/08:05 to/)).toBeOnTheScreen();
  });

  it('keeps the search when Android creates the screen again', async () => {
    const app = await start();
    await search();
    await app.unmount();
    await start();
    expect(screen.getByLabelText(/08:05 to/)).toBeOnTheScreen();
    expect(asked('plan')).toHaveLength(1);
  });

  it('arrives by a chosen time', async () => {
    await start();
    await search();
    await fireEvent.press(screen.getByText('Leaving now'));
    await fireEvent.press(screen.getByText('Arrive by'));
    await fireEvent.press(screen.getByText('tomorrow'));
    await fireEvent(screen.getByLabelText('Hour'), 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    await fireEvent.press(screen.getByText('Show the ways'));
    await settle();
    expect(asked('plan').at(-1)).toMatchObject({
      when: 'arriveBy',
      moment: { day: '2026-06-11', second: 8 * 3600 + 50 * 60 },
    });
    expect(screen.getByText('Arriving tomorrow by 08:50')).toBeOnTheScreen();
  });
});
