import { render, screen } from '@testing-library/react-native';
import type { SpecialDay } from '../src/core/answers';
import { Notices } from '../src/trip/Notices';

jest.mock('../src/text/messages', () => ({
  ...jest.requireActual('../src/text/messages'),
  phoneLanguage: () => 'en',
}));

const outside = (day: string): SpecialDay => ({
  day,
  kind: 'outsideTimetable',
});

it.each([
  ['the day after the last one', '2027-01-01', 1],
  ['the night before the first one', '2026-05-31', 0],
])('says that the timetable ended only for %s', async (_, day, lines) => {
  await render(
    <Notices
      specialDays={[outside(day)]}
      lastDay="2026-12-31"
      now={{ day: '2026-06-01', second: 0 }}
    />,
  );
  expect(screen.queryAllByText(/timetable ends/)).toHaveLength(lines);
});
