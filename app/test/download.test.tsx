import { act, fireEvent, screen } from '@testing-library/react-native';
import {
  CENTER,
  core,
  failure,
  offer,
  settle,
  start,
  preparePhone,
} from './phone';

jest.mock('../src/text/messages', () => ({
  ...jest.requireActual('../src/text/messages'),
  phoneLanguage: jest.fn(),
}));

const LARGER = offer.manifest.replace('10485760', String(30 * 1024 * 1024));

beforeEach(preparePhone);
afterEach(() => jest.useRealTimers());

describe('download', () => {
  beforeEach(() => core.installedCities.mockResolvedValue([]));

  it('downloads the city and opens it', async () => {
    let finish = () => {};
    core.downloadCity.mockReturnValue(
      new Promise(resolve => {
        finish = resolve;
      }),
    );
    await start();
    expect(screen.getByText('Vila Fictícia')).toBeOnTheScreen();

    const button = screen.getByText('Download 10.0 MB');
    await fireEvent.press(button);
    const report = core.onDownloadProgress.mock.lastCall![0];
    await act(async () => {
      report(42);
    });
    expect(screen.getByText('42% downloaded')).toBeOnTheScreen();

    await act(async () => finish());
    await settle();
    expect(screen.getByText('Where to?')).toBeOnTheScreen();
    expect(core.downloadCity).toHaveBeenCalledTimes(1);
  });

  it('warns about mobile data before using it', async () => {
    core.offerCity.mockResolvedValue({ ...offer, isMetered: true });
    await start();
    expect(screen.getByText(/You are on mobile data/)).toBeOnTheScreen();
    expect(screen.getByText('Use mobile data for 10.0 MB')).toBeOnTheScreen();
    expect(core.downloadCity).not.toHaveBeenCalled();
  });

  it.each([
    ['the network changed', { isMetered: true }, 'Use mobile data for 10.0 MB'],
    ['the city grew', { manifest: LARGER }, 'Download 30.0 MB'],
  ])('asks again when %s before the touch', async (_, change, label) => {
    await start();
    core.offerCity.mockResolvedValue({ ...offer, ...change });
    await fireEvent.press(screen.getByText('Download 10.0 MB'));
    await settle();
    expect(core.downloadCity).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText(label));
    await settle();
    expect(core.downloadCity).toHaveBeenCalledTimes(1);
  });

  it('does not start after a pause during the last question', async () => {
    await start();
    let answer = (_: typeof offer) => {};
    core.offerCity.mockReturnValueOnce(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    await fireEvent.press(screen.getByText('Download 10.0 MB'));
    await fireEvent.press(screen.getByText('Pause'));
    await act(async () => answer(offer));
    await settle();
    expect(core.downloadCity).not.toHaveBeenCalled();
    expect(screen.getByText('Download 10.0 MB')).toBeOnTheScreen();
  });

  it('deletes the favorites beside the only city of the server', async () => {
    core.writeNote(
      'favorites',
      JSON.stringify({ version: 2, cities: { vila: { home: CENTER } } }),
    );
    await start();
    expect(screen.getByText('Download 10.0 MB')).toBeOnTheScreen();
    expect(screen.getByText('Delete favorites')).toBeOnTheScreen();
  });

  it('continues an interrupted download', async () => {
    core.downloadCity.mockRejectedValue(failure('offline'));
    await start();
    core.offerCity.mockResolvedValue({
      ...offer,
      receivedBytes: 6 * 1024 * 1024,
    });
    await fireEvent.press(screen.getByText('Download 10.0 MB'));
    await settle();
    expect(screen.getByText(/did not answer/)).toBeOnTheScreen();
    expect(screen.getByText('Download the last 4.0 MB')).toBeOnTheScreen();
  });

  it('offers another try without a server', async () => {
    core.offerCity.mockRejectedValueOnce(failure('offline'));
    await start();
    await fireEvent.press(screen.getByText('Try again'));
    await settle();
    expect(screen.getByText('Download 10.0 MB')).toBeOnTheScreen();
  });

  it.each(['storage_full', 'damaged', 'newer_version', 'wrong_answer'])(
    'explains %s',
    async code => {
      core.downloadCity.mockRejectedValue(failure(code));
      await start();
      await fireEvent.press(screen.getByText('Download 10.0 MB'));
      await settle();
      expect(screen.getByRole('alert')).toBeOnTheScreen();
      expect(screen.queryByText(/Something went wrong/)).toBeNull();
    },
  );
});

it('downloads again when the files of the phone are damaged', async () => {
  core.openCity.mockRejectedValue(failure('damaged'));
  await start();
  expect(screen.getByText(/city files are damaged/)).toBeOnTheScreen();
  expect(screen.getByText('Download 10.0 MB')).toBeOnTheScreen();
});

it('explains a phone that cannot start the calculation', async () => {
  core.openCity.mockRejectedValue(failure('core_unavailable'));
  await start();
  expect(screen.getByText(/could not start/)).toBeOnTheScreen();
  expect(screen.queryByText('Try again')).toBeNull();
});
