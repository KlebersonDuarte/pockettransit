import { act, render } from '@testing-library/react-native';
import App from '../App';
import { knownCities } from '../src/city/cities';
import { cityDownload, cityState } from '../src/city/cityState';
import { cityUpdate, forgetLastCheck } from '../src/city/cityUpdate';
import type {
  Departures,
  FoundPlace,
  PlanAnswer,
  RideDetails,
} from '../src/core/answers';
import { favorites } from '../src/favorites/favorites';
import { guide } from '../src/guide/guideState';
import NativeTransitCore from '../src/native/NativeTransitCore';
import { navigation } from '../src/state/navigation';
import { phoneLanguage } from '../src/text/messages';
import { plan } from '../src/trip/plan';
import { contract } from './contracts';
import { FakeServer } from './fakeServer';

export const core = jest.mocked(NativeTransitCore!);

const manifestOf = (city: string, name: string) =>
  JSON.stringify({
    city,
    name,
    version: '20260610-00000000',
    createdOn: '2026-06-01',
    lastDay: '2026-12-31',
    area: { south: -20, west: -44, north: -19.8, east: -43.8 },
    sources: {
      timetable: {
        url: 'https://example.com',
        license: 'CC BY 4.0',
        credit: 'Prefeitura',
      },
      map: {
        url: 'https://example.com',
        license: 'ODbL 1.0',
        credit: '© OpenStreetMap',
      },
    },
    files: [{ name: 'map.pmtiles', bytes: 10 * 1024 * 1024 }],
  });
export const openOf = (city: string, name: string) => ({
  manifest: manifestOf(city, name),
  mapPath: `/${city}/map`,
  stopsPath: `/${city}/stops`,
});
export const installedOf = (city: string, name: string, isChosen = false) => ({
  manifest: manifestOf(city, name),
  usedBytes: 12 * 1024 * 1024,
  isChosen,
});
export const VILLAGE = ['vila', 'Vila Fictícia'] as const;
export const open = openOf(...VILLAGE);
export const offer = {
  manifest: open.manifest,
  receivedBytes: 0,
  isMetered: false,
  isUpdate: false,
};

export const CENTER = { name: 'Praça Central, 10', lat: -19.9, lon: -43.9 };
export const STATION = { name: 'Estação Norte', lat: -19.9, lon: -43.88 };

export const READY = {
  isAllowed: true,
  isPrecise: true,
  isLocationOn: true,
  canAlert: true,
};

type Question = { ask: string; text?: string };
/** What Rust answers to each question. An error is thrown. */
export const answers: Record<string, unknown> = {};

export function failure(code: string) {
  return Object.assign(new Error(code), { code });
}

export const asked = (name: string) =>
  core.ask.mock.calls
    .map(([text]) => JSON.parse(text))
    .filter(question => question.ask === name);

export async function settle(millis = 0) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(millis);
  });
}

export async function start() {
  const app = await render(<App />);
  await settle();
  return app;
}

export function preparePhone() {
  jest.useFakeTimers({ now: new Date('2026-06-10T10:46:40Z') });
  jest.mocked(phoneLanguage).mockReturnValue('en');
  cityState.reset();
  cityDownload.reset();
  knownCities.reset();
  cityUpdate.reset();
  forgetLastCheck();
  navigation.reset();
  favorites.reset();
  plan.reset();
  guide.reset();
  FakeServer.start();
  core.serverAddress.mockReturnValue('http://127.0.0.1:4080');
  const notes = new Map<string, string | null>();
  core.readNote.mockImplementation(name => notes.get(name) ?? null);
  core.writeNote.mockImplementation((name, text) => {
    notes.set(name, text);
  });
  core.installedCities.mockResolvedValue([installedOf(...VILLAGE, true)]);
  core.listCities.mockResolvedValue([{ city: 'vila', name: 'Vila Fictícia' }]);
  core.openCity.mockResolvedValue(open);
  core.downloadCity.mockResolvedValue(undefined);
  core.deleteCity.mockResolvedValue(undefined);
  core.offerCity.mockResolvedValue(offer);
  core.currentTrip.mockResolvedValue(null);
  core.startTrip.mockResolvedValue(undefined);
  core.tripReadiness.mockReturnValue(READY);
  core.onDownloadProgress.mockReturnValue({ remove: jest.fn() } as never);
  Object.assign(answers, {
    info: contract('info').answer,
    find: contract<FoundPlace[]>('find').answer,
    nearestStop: contract('nearest-stop').answer,
    plan: contract<PlanAnswer>('plan').answer,
    ride: contract<RideDetails>('ride').answer,
    coming: contract('coming').answer,
    departures: contract<Departures>('departures').answer,
  });
  core.ask.mockImplementation(async text => {
    const { ask } = JSON.parse(text) as Question;
    const answer = answers[ask];
    if (answer instanceof Error) throw answer;
    return JSON.stringify(answer);
  });
}
