import { act, fireEvent, screen } from '@testing-library/react-native';
import { chooseCity } from '../src/city/cities';
import { cityState } from '../src/city/cityState';
import { guide } from '../src/guide/guideState';
import { go, goBack, navigation, planBetween } from '../src/state/navigation';
import {
  CENTER,
  STATION,
  VILLAGE,
  core,
  failure,
  installedOf,
  offer,
  openOf,
  preparePhone,
  settle,
  start,
} from './phone';

jest.mock('../src/text/messages', () => ({
  ...jest.requireActual('../src/text/messages'),
  phoneLanguage: jest.fn(),
}));

const HAMLET = ['aldeia', 'Aldeia Inventada'] as const;
const BOTH = [
  { city: 'aldeia', name: 'Aldeia Inventada' },
  { city: 'vila', name: 'Vila Fictícia' },
];

const offerOf = (city: string, name: string) => ({
  ...offer,
  manifest: openOf(city, name).manifest,
});

beforeEach(() => {
  preparePhone();
  core.listCities.mockResolvedValue(BOTH);
  core.openCity.mockImplementation(async name =>
    name === 'vila' ? openOf(...VILLAGE) : openOf(...HAMLET),
  );
  core.offerCity.mockImplementation(async name =>
    name === 'vila' ? offerOf(...VILLAGE) : offerOf(...HAMLET),
  );
});
afterEach(() => jest.useRealTimers());

const press = async (text: string | RegExp) => {
  await fireEvent.press(screen.getByText(text));
  await settle();
};
const pressLabel = async (label: string) => {
  await fireEvent.press(screen.getByLabelText(label));
  await settle();
};
const openCities = async () => {
  await act(async () => go({ name: 'cities' }));
  await settle();
};
const bothInstalled = () =>
  core.installedCities.mockResolvedValue([
    installedOf(...HAMLET),
    installedOf(...VILLAGE, true),
  ]);
const openName = () => {
  const state = cityState.get();
  return state.status === 'ready' ? state.city.manifest.city : null;
};
const holdDownload = () => {
  let finish = () => {};
  core.downloadCity.mockReturnValue(
    new Promise(resolve => {
      finish = resolve;
    }),
  );
  return async () => {
    bothInstalled();
    await act(async () => finish());
    await settle();
  };
};

describe('first city', () => {
  beforeEach(() => core.installedCities.mockResolvedValue([]));

  it('asks which one, downloads it and opens it', async () => {
    await start();
    expect(screen.getByText('Which city?')).toBeOnTheScreen();
    expect(core.offerCity).not.toHaveBeenCalled();
    await press('Aldeia Inventada');
    await press('Download 10.0 MB');
    expect(core.downloadCity).toHaveBeenCalledWith('aldeia');
    expect(openName()).toBe('aldeia');
    expect(screen.getByText('Where to?')).toBeOnTheScreen();
  });

  it('goes back to the list', async () => {
    await start();
    await press('Aldeia Inventada');
    await press('Choose another city');
    await press('Vila Fictícia');
    await press('Download 10.0 MB');
    expect(core.downloadCity).toHaveBeenCalledWith('vila');
  });

  it('ignores the offer of a city that was left', async () => {
    let answer = (_: typeof offer) => {};
    await start();
    core.offerCity.mockReturnValueOnce(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    await press('Aldeia Inventada');
    await settle(500);
    core.offerCity.mockResolvedValue(offerOf(...VILLAGE));
    await act(async () => goBack());
    await act(async () => answer(offerOf(...HAMLET)));
    expect(screen.getByText('Aldeia Inventada')).toBeOnTheScreen();
  });

  it('explains the list that did not come and tries again', async () => {
    core.listCities.mockRejectedValueOnce(failure('offline'));
    await start();
    expect(screen.getByText(/did not answer/)).toBeOnTheScreen();
    await press('Try again');
    expect(screen.getByText('Which city?')).toBeOnTheScreen();
  });
});

it('leaves the favorites of the previous version in their city', async () => {
  bothInstalled();
  core.writeNote(
    'favorites',
    JSON.stringify({
      version: 1,
      places: [STATION],
      trips: [],
    }),
  );
  await start();
  expect(screen.getByText('Estação Norte')).toBeOnTheScreen();
  await openCities();
  await press('Aldeia Inventada');
  expect(openName()).toBe('aldeia');
  expect(screen.queryByText('Estação Norte')).toBeNull();
  await openCities();
  await press('Vila Fictícia');
  expect(screen.getByText('Estação Norte')).toBeOnTheScreen();
});

it('opens the city chosen last', async () => {
  bothInstalled();
  await start();
  expect(core.openCity).toHaveBeenCalledWith('vila');
  expect(core.listCities).not.toHaveBeenCalled();
});

it('changes to an installed city without internet', async () => {
  bothInstalled();
  core.listCities.mockRejectedValue(failure('offline'));
  await start();
  await act(async () => planBetween(CENTER, STATION));
  await openCities();
  expect(screen.getByText(/Open now, 12.0 MB/)).toBeOnTheScreen();
  expect(screen.getByText(/Only the cities of this phone/)).toBeOnTheScreen();
  await press('Aldeia Inventada');
  expect(openName()).toBe('aldeia');
  expect(navigation.get()).toMatchObject({
    screens: [{ name: 'start' }],
    from: null,
    to: null,
  });
  expect(core.downloadCity).not.toHaveBeenCalled();
});

it('changes only once with two touches', async () => {
  bothInstalled();
  await start();
  await openCities();
  await act(async () => {
    expect(chooseCity('aldeia')).toBe(true);
    expect(chooseCity('aldeia')).toBe(false);
  });
  await settle();
  expect(core.openCity.mock.calls).toEqual([['vila'], ['aldeia']]);
});

it('downloads another city and opens it for who waits', async () => {
  await start();
  await openCities();
  await press('Aldeia Inventada');
  const finish = holdDownload();
  await press('Download 10.0 MB');
  await act(async () => core.onDownloadProgress.mock.lastCall![0](42));
  expect(screen.getByText('42% downloaded')).toBeOnTheScreen();
  expect(openName()).toBe('vila');
  await finish();
  expect(openName()).toBe('aldeia');
});

it('never changes the city of who went on using the app', async () => {
  await start();
  await openCities();
  await press('Aldeia Inventada');
  const finish = holdDownload();
  await press('Download 10.0 MB');
  await act(async () => goBack());
  await finish();
  expect(openName()).toBe('vila');
  expect(
    screen.getByText('Aldeia Inventada is on this phone.'),
  ).toBeOnTheScreen();
});

it('deletes the favorites even without a city', async () => {
  core.writeNote(
    'favorites',
    JSON.stringify({ version: 2, cities: { vila: { home: CENTER } } }),
  );
  core.installedCities.mockResolvedValue([]);
  await start();
  await press('Delete favorites');
  await press('Delete');
  expect(screen.queryByText(/^Delete everything saved/)).toBeNull();
  expect(core.readNote('favorites')).toBeNull();
  expect(screen.queryByText('Delete favorites')).toBeNull();
});

it('asks once about a city touched twice', async () => {
  await start();
  await openCities();
  let answer = (_: typeof offer) => {};
  core.offerCity.mockReturnValue(
    new Promise(resolve => {
      answer = resolve;
    }),
  );
  await press('Aldeia Inventada');
  await press('Aldeia Inventada');
  const askedCities = core.offerCity.mock.calls.map(([name]) => name);
  expect(askedCities.filter(name => name === 'aldeia')).toHaveLength(1);
  await act(async () => answer(offerOf(...HAMLET)));
  expect(screen.getByText('Download 10.0 MB')).toBeOnTheScreen();
});

it('does one download at a time', async () => {
  core.offerCity.mockImplementation(async name =>
    name === 'vila'
      ? { ...offerOf(...VILLAGE), isUpdate: true }
      : offerOf(...HAMLET),
  );
  await start();
  holdDownload();
  await press('New timetable');
  await openCities();
  await press('Aldeia Inventada');
  expect(screen.getByText(/Wait for the download/)).toBeOnTheScreen();
  expect(core.downloadCity.mock.calls).toEqual([['vila']]);
});

it.each(['offline', 'storage_full', 'untrusted'])(
  'keeps the open city when the download fails: %s',
  async code => {
    await start();
    await openCities();
    await press('Aldeia Inventada');
    core.downloadCity.mockRejectedValue(failure(code));
    await press('Download 10.0 MB');
    expect(screen.getByRole('alert')).toBeOnTheScreen();
    expect(screen.getByText('Download 10.0 MB')).toBeOnTheScreen();
    expect(openName()).toBe('vila');
  },
);

it('does not change city during a trip', async () => {
  bothInstalled();
  await start();
  await openCities();
  core.openCity.mockRejectedValue(failure('trip_running'));
  await press('Aldeia Inventada');
  expect(screen.getByText(/after the trip/)).toBeOnTheScreen();
  expect(openName()).toBe('vila');
});

it('offers the download of an installed city with damaged files', async () => {
  bothInstalled();
  await start();
  await openCities();
  core.openCity.mockRejectedValueOnce(failure('damaged'));
  await press('Aldeia Inventada');
  expect(screen.getByText(/city files are damaged/)).toBeOnTheScreen();
  expect(screen.getByText('Download 10.0 MB')).toBeOnTheScreen();
  expect(openName()).toBe('vila');
});

describe('deletion', () => {
  beforeEach(bothInstalled);

  it('asks first, and can be cancelled', async () => {
    await start();
    await openCities();
    await pressLabel('Delete Aldeia Inventada');
    expect(screen.getByText(/free 12.0 MB/)).toBeOnTheScreen();
    await press('Cancel');
    expect(core.deleteCity).not.toHaveBeenCalled();
  });

  it('deletes a city that is not open', async () => {
    await start();
    await openCities();
    await pressLabel('Delete Aldeia Inventada');
    core.installedCities.mockResolvedValue([installedOf(...VILLAGE, true)]);
    await press('Delete');
    expect(core.deleteCity).toHaveBeenCalledWith('aldeia');
    expect(screen.getByText('Aldeia Inventada deleted.')).toBeOnTheScreen();
    expect(screen.getByText('Not on this phone yet')).toBeOnTheScreen();
    expect(openName()).toBe('vila');
  });

  it('opens another one after the open city', async () => {
    await start();
    await openCities();
    await pressLabel('Delete Vila Fictícia');
    core.installedCities.mockResolvedValue([installedOf(...HAMLET, true)]);
    await press('Delete');
    expect(openName()).toBe('aldeia');
    expect(screen.getByText('Where to?')).toBeOnTheScreen();
  });

  it('returns to the first screen after the last city', async () => {
    core.installedCities.mockResolvedValue([installedOf(...VILLAGE, true)]);
    await start();
    await openCities();
    await pressLabel('Delete Vila Fictícia');
    core.installedCities.mockResolvedValue([]);
    await press('Delete');
    expect(screen.getByText('Which city?')).toBeOnTheScreen();
    expect(screen.queryByTestId('map')).toBeNull();
  });

  it('keeps the city of a trip in progress', async () => {
    await start();
    await openCities();
    await act(async () =>
      guide.set({
        course: { destination: STATION, rides: [] } as never,
        update: null,
        hasArrived: false,
      }),
    );
    await pressLabel('Delete Vila Fictícia');
    await press('Delete');
    expect(core.deleteCity).not.toHaveBeenCalled();
    expect(screen.getByText(/after the trip/)).toBeOnTheScreen();
    expect(openName()).toBe('vila');
  });

  it('opens the city again when it cannot be deleted', async () => {
    await start();
    await openCities();
    await pressLabel('Delete Vila Fictícia');
    core.deleteCity.mockRejectedValue(failure('unexpected'));
    await press('Delete');
    expect(openName()).toBe('vila');
    expect(screen.getByText(/Something went wrong/)).toBeOnTheScreen();
  });
});
