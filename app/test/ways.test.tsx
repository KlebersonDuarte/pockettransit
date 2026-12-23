import { act, fireEvent, screen } from '@testing-library/react-native';
import type { PlanAnswer } from '../src/core/answers';
import { planBetween } from '../src/state/navigation';
import { contract } from './contracts';
import {
  CENTER,
  STATION,
  answers,
  asked,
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
