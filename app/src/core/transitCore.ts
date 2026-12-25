import type {
  CityOffer,
  InstalledCity as NativeInstalledCity,
  ListedCity,
  OpenCity,
  RunningTrip,
  TripReadiness,
} from '../native/NativeTransitCore';
import NativeTransitCore from '../native/NativeTransitCore';
import type {
  ApproachingBus,
  Departures,
  FoundPlace,
  Holiday,
  Moment,
  PlanAnswer,
  Point,
  RideDetails,
  When,
} from './answers';

export type { ListedCity, OpenCity, TripReadiness };

export type Failure =
  | 'offline'
  | 'wrong_answer'
  | 'untrusted'
  | 'damaged'
  | 'newer_version'
  | 'storage_full'
  | 'trip_running'
  | 'cancelled'
  | 'core_unavailable'
  | 'location_denied'
  | 'location_off'
  | 'location_timeout'
  | 'unexpected';

const FAILURES: readonly string[] = [
  'offline',
  'wrong_answer',
  'untrusted',
  'damaged',
  'newer_version',
  'storage_full',
  'trip_running',
  'cancelled',
  'core_unavailable',
  'location_denied',
  'location_off',
  'location_timeout',
] satisfies Failure[];

export function failureOf(error: unknown): Failure {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && FAILURES.includes(code)
    ? (code as Failure)
    : 'unexpected';
}

function core() {
  if (!NativeTransitCore) {
    throw Object.assign(new Error('Native core is missing'), {
      code: 'core_unavailable',
    });
  }
  return NativeTransitCore;
}

async function ask<Answer>(question: object): Promise<Answer> {
  return JSON.parse(await core().ask(JSON.stringify(question)));
}

export type Source = { url: string; license: string; credit: string };

export type CityManifest = {
  city: string;
  name: string;
  version: string;
  createdOn: string;
  lastDay: string;
  area: { south: number; west: number; north: number; east: number };
  sources: { timetable: Source; map: Source };
  files: { name: string; bytes: number }[];
};

export type City = {
  manifest: CityManifest;
  timeZone: string;
  /** Longitude and latitude where the buses are, to start the map. */
  center: [number, number];
  mapPath: string;
  stopsPath: string;
};

export function totalBytes(manifest: CityManifest): number {
  return manifest.files.reduce((total, file) => total + file.bytes, 0);
}

async function describe(open: OpenCity): Promise<City> {
  const { timeZone, center } = await ask<{
    timeZone: string;
    center: [number, number] | null;
  }>({ ask: 'info' });
  const manifest: CityManifest = JSON.parse(open.manifest);
  const { west, east, south, north } = manifest.area;
  return {
    manifest,
    timeZone,
    center: center ?? [(west + east) / 2, (south + north) / 2],
    mapPath: open.mapPath,
    stopsPath: open.stopsPath,
  };
}

export type InstalledCity = Omit<NativeInstalledCity, 'manifest'> & {
  manifest: CityManifest;
};

export async function installedCities(): Promise<InstalledCity[]> {
  const installed = await core().installedCities();
  return installed.map(city => ({
    ...city,
    manifest: JSON.parse(city.manifest),
  }));
}

export async function listCities(): Promise<ListedCity[]> {
  return core().listCities();
}

export async function openCity(name: string): Promise<City> {
  return describe(await core().openCity(name));
}

export async function deleteCity(name: string): Promise<void> {
  await core().deleteCity(name);
}

export type Offer = Omit<CityOffer, 'manifest'> & { manifest: CityManifest };

export async function offerCity(name: string): Promise<Offer> {
  const offer = await core().offerCity(name);
  return { ...offer, manifest: JSON.parse(offer.manifest) };
}

export async function downloadCity(
  name: string,
  onProgress: (percent: number) => void,
): Promise<void> {
  const subscription = core().onDownloadProgress(onProgress);
  try {
    await core().downloadCity(name);
  } finally {
    subscription.remove();
  }
}

export function missingBytes({ manifest, receivedBytes }: Offer): number {
  return totalBytes(manifest) - receivedBytes;
}

export function cancelDownload() {
  NativeTransitCore?.cancelDownload();
}

export function serverAddress(): string | null {
  return NativeTransitCore?.serverAddress() ?? null;
}

export async function locate(): Promise<Point & { accuracy: number }> {
  return core().locate();
}

export function tripReadiness(): TripReadiness {
  return core().tripReadiness();
}

export function startTrip(course: string): Promise<void> {
  return core().startTrip(course);
}

export function endTrip() {
  NativeTransitCore?.endTrip();
}

export async function currentTrip(): Promise<RunningTrip | null> {
  return core().currentTrip();
}

/** An empty text means that the person ended the trip. */
export function onTripUpdate(listener: (update: string) => void) {
  NativeTransitCore?.onTripUpdate(listener);
}

export function readNote(name: string): string | null {
  return NativeTransitCore?.readNote(name) ?? null;
}

export function writeNote(name: string, text: string | null) {
  NativeTransitCore?.writeNote(name, text);
}

export function findPlaces(
  text: string,
  near: Point | null,
): Promise<FoundPlace[]> {
  return ask({ ask: 'find', text, near: near && pointOf(near), limit: 20 });
}

export function nearestStop(point: Point): Promise<FoundPlace | null> {
  return ask({ ask: 'nearestStop', point: pointOf(point) });
}

export function planTrip(question: {
  from: Point;
  to: Point;
  moment: Moment;
  when: When;
  holiday: Holiday;
}): Promise<PlanAnswer> {
  return ask({
    ask: 'plan',
    ...question,
    from: pointOf(question.from),
    to: pointOf(question.to),
  });
}

export function departuresOf(
  stop: number,
  moment: Moment,
  holiday: Holiday,
): Promise<Departures> {
  return ask({ ask: 'departures', stop, moment, holiday });
}

export function rideDetails(ride: {
  pattern: number;
  trip: number;
  board: number;
  leave: number;
}): Promise<RideDetails> {
  const { pattern, trip, board, leave } = ride;
  return ask({ ask: 'ride', pattern, trip, board, leave });
}

export type SeenBus = Point & {
  vehicle: string;
  trip: string;
  second: number;
};

export function comingBuses(
  ride: { pattern: number; board: number; leave: number },
  buses: SeenBus[],
): Promise<ApproachingBus[]> {
  const { pattern, board, leave } = ride;
  return ask({ ask: 'coming', pattern, board, leave, buses });
}

function pointOf({ lat, lon }: Point): Point {
  return { lat, lon };
}
