import type { Spot } from '../state/navigation';
import { createStore } from '../state/store';
import { readNote, writeNote } from '../core/transitCore';

const NOTE = 'favorites';
const VERSION = 2;
export const MOST_FAVORITES = 50;
const LONGEST_NAME = 200;

export type FavoriteTrip = { from: Spot; to: Spot };

export type Favorites = {
  home: Spot | null;
  work: Spot | null;
  places: Spot[];
  trips: FavoriteTrip[];
};

const none: Favorites = { home: null, work: null, places: [], trips: [] };

/** Of the open city. */
export const favorites = createStore<Favorites>(none);
let everyCity: Record<string, Favorites> = {};
let openCity = '';

function spotOf(value: unknown): Spot | null {
  const { name, lat, lon } = (value ?? {}) as Partial<Spot>;
  const isValid =
    typeof name === 'string' &&
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180;
  return isValid ? { name: name.slice(0, LONGEST_NAME), lat, lon } : null;
}

function listOf<Item>(
  value: unknown,
  read: (item: unknown) => Item | null,
): Item[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(read)
    .filter((item): item is Item => item !== null)
    .slice(0, MOST_FAVORITES);
}

function favoritesOf(value: unknown): Favorites {
  const saved = (value ?? {}) as Partial<Record<keyof Favorites, unknown>>;
  return {
    home: spotOf(saved.home),
    work: spotOf(saved.work),
    places: listOf(saved.places, spotOf),
    trips: listOf(saved.trips, item => {
      const { from, to } = (item ?? {}) as Partial<FavoriteTrip>;
      const ends = { from: spotOf(from), to: spotOf(to) };
      return ends.from && ends.to ? { from: ends.from, to: ends.to } : null;
    }),
  };
}

/**
 * Accepts what it understands, so that a damaged note never stops the app.
 * The first version had only one city.
 */
export function parseFavorites(
  text: string | null,
  city: string,
): Record<string, Favorites> {
  try {
    const saved = JSON.parse(text ?? 'null');
    if (saved?.version === 1) return { [city]: favoritesOf(saved) };
    if (saved?.version !== VERSION) return {};
    return Object.fromEntries(
      Object.entries(saved.cities ?? {}).map(([name, value]) => [
        name,
        favoritesOf(value),
      ]),
    );
  } catch {
    return {};
  }
}

export function loadFavorites(city: string) {
  const note = readNote(NOTE);
  openCity = city;
  everyCity = parseFavorites(note, city);
  favorites.set(everyCity[city] ?? none);
  // Otherwise the next city would also take the favorites of the first version.
  if (note && Object.keys(everyCity).length) writeCities();
}

function writeCities() {
  writeNote(NOTE, JSON.stringify({ version: VERSION, cities: everyCity }));
}

function save(next: Favorites) {
  everyCity = { ...everyCity, [openCity]: next };
  favorites.set(next);
  writeCities();
}

export function deleteFavorites() {
  everyCity = {};
  favorites.set(none);
  writeNote(NOTE, null);
}

/** Also before any city opens, because deleting a city keeps its favorites. */
export function hasFavorites() {
  return Object.values(parseFavorites(readNote(NOTE), openCity)).some(
    ({ home, work, places, trips }) =>
      Boolean(home || work || places.length || trips.length),
  );
}

function isSamePlace(a: Spot, b: Spot): boolean {
  return a.name === b.name && a.lat === b.lat && a.lon === b.lon;
}

function isSameTrip(a: FavoriteTrip, b: FavoriteTrip): boolean {
  return isSamePlace(a.from, b.from) && isSamePlace(a.to, b.to);
}

const withoutHere = ({ name, lat, lon }: Spot): Spot => ({ name, lat, lon });

export function savePlace(field: 'home' | 'work', spot: Spot | null) {
  save({ ...favorites.get(), [field]: spot && withoutHere(spot) });
}

export function isFavoritePlace({ places }: Favorites, spot: Spot): boolean {
  return places.some(other => isSamePlace(other, spot));
}

export function isFavoriteTrip(
  { trips }: Favorites,
  trip: FavoriteTrip,
): boolean {
  return trips.some(other => isSameTrip(other, trip));
}

/** Returns false when there is no room for another one. */
export function togglePlace(spot: Spot): boolean {
  const current = favorites.get();
  if (isFavoritePlace(current, spot)) {
    const places = current.places.filter(other => !isSamePlace(other, spot));
    save({ ...current, places });
    return true;
  }
  if (current.places.length >= MOST_FAVORITES) return false;
  save({ ...current, places: [withoutHere(spot), ...current.places] });
  return true;
}

export function toggleTrip(trip: FavoriteTrip): boolean {
  const current = favorites.get();
  if (isFavoriteTrip(current, trip)) {
    const trips = current.trips.filter(other => !isSameTrip(other, trip));
    save({ ...current, trips });
    return true;
  }
  if (current.trips.length >= MOST_FAVORITES) return false;
  const added = { from: withoutHere(trip.from), to: withoutHere(trip.to) };
  save({ ...current, trips: [added, ...current.trips] });
  return true;
}
