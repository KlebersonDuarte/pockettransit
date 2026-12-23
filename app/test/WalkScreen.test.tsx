import { act, fireEvent, render, screen } from '@testing-library/react-native';
import App from '../App';
import NativeTransitCore from '../src/native/NativeTransitCore';
import { phoneLanguage } from '../src/text/messages';

jest.mock('../src/text/messages', () => ({
  ...jest.requireActual('../src/text/messages'),
  phoneLanguage: jest.fn(),
}));

const core = jest.mocked(NativeTransitCore!);

type Estimate = { meters: number; seconds: number };

function failure(code: string) {
  return Object.assign(new Error(code), { code });
}

function touchMap(lon: number, lat: number) {
  return fireEvent(screen.getByTestId('map'), 'press', {
    nativeEvent: { lngLat: [lon, lat] },
  });
}

beforeEach(() => {
  jest.mocked(phoneLanguage).mockReturnValue('en');
  core.prepareBundledCity.mockResolvedValue({ mapPath: '/map', bytes: 1 });
  core.walkingEstimate.mockResolvedValue({ meters: 1865, seconds: 1555 });
});

it('shows the map and the first walk', async () => {
  await render(<App />);

  expect(await screen.findByTestId('map')).toBeOnTheScreen();
  expect(await screen.findByText('26 min')).toBeOnTheScreen();
  expect(screen.getByText('1.9 km')).toBeOnTheScreen();
  expect(screen.getByText('© OpenStreetMap')).toBeOnTheScreen();
});

it('speaks Portuguese on a phone in Portuguese', async () => {
  jest.mocked(phoneLanguage).mockReturnValue('pt');

  await render(<App />);

  expect(await screen.findByText('1,9 km')).toBeOnTheScreen();
  expect(screen.getByText(/A pé desde/)).toBeOnTheScreen();
});

it('calculates the touched point', async () => {
  await render(<App />);
  await screen.findByTestId('map');
  core.walkingEstimate.mockResolvedValue({ meters: 444, seconds: 370 });

  await touchMap(-43.94, -19.93);

  expect(await screen.findByText('440 m')).toBeOnTheScreen();
  expect(core.walkingEstimate).toHaveBeenLastCalledWith(
    -19.932,
    -43.938,
    -19.93,
    -43.94,
  );
});

it('ignores a late answer of an older touch', async () => {
  await render(<App />);
  await screen.findByText('26 min');
  const answers: ((estimate: Estimate) => void)[] = [];
  core.walkingEstimate.mockImplementation(
    () => new Promise(resolve => answers.push(resolve)),
  );

  await touchMap(-43.94, -19.93);
  await touchMap(-43.95, -19.94);
  await act(async () => answers[1]({ meters: 600, seconds: 500 }));
  await act(async () => answers[0]({ meters: 100, seconds: 84 }));

  expect(screen.getByText('600 m')).toBeOnTheScreen();
  expect(screen.queryByText('100 m')).toBeNull();
});

it.each([0, 19])('explains a touch %d m from the origin', async meters => {
  core.walkingEstimate.mockResolvedValue({ meters, seconds: meters });

  await render(<App />);

  expect(await screen.findByText(/already there/)).toBeOnTheScreen();
  expect(screen.queryByTestId('strap')).toBeNull();
});

it('keeps the calculation and offers another try without space for the map', async () => {
  core.prepareBundledCity.mockRejectedValueOnce(failure('storage_full'));
  await render(<App />);

  expect(await screen.findByText(/not enough space/)).toBeOnTheScreen();
  expect(await screen.findByText('26 min')).toBeOnTheScreen();
  expect(screen.queryByText(/Touch the map/)).toBeNull();

  await fireEvent.press(screen.getByText('Try again'));

  expect(await screen.findByTestId('map')).toBeOnTheScreen();
});

it('offers another try when the map cannot be drawn', async () => {
  await render(<App />);

  await fireEvent(await screen.findByTestId('map'), 'didFailLoadingMap');

  expect(await screen.findByText(/could not be opened/)).toBeOnTheScreen();
});

it('explains a phone that cannot start the calculation', async () => {
  core.walkingEstimate.mockRejectedValue(failure('core_unavailable'));

  await render(<App />);

  expect(await screen.findByText(/could not start/)).toBeOnTheScreen();
});

it('keeps the chosen point when the screen is created again', async () => {
  const first = await render(<App />);
  await screen.findByTestId('map');
  await touchMap(-43.94, -19.93);
  await first.unmount();
  core.walkingEstimate.mockClear();

  await render(<App />);
  await screen.findByTestId('map');

  expect(core.walkingEstimate).toHaveBeenCalledTimes(1);
  expect(core.walkingEstimate).toHaveBeenCalledWith(
    -19.932,
    -43.938,
    -19.93,
    -43.94,
  );
});
