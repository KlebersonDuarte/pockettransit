import type { Spot } from '../state/navigation';
import { createStore } from '../state/store';
import { readNote, writeNote } from '../core/transitCore';

const NOTE = 'favorites';
const VERSION = 1;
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

export const favorites = createStore<Favorites>(none);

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

/** Accepts what it understands, so that a damaged note never stops the app. */
export function parseFavorites(text: string | null): Favorites {
  try {
    const saved = JSON.parse(text ?? 'null');
    if (saved?.version !== VERSION) return none;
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
  } catch {
    return none;
  }
}

export function loadFavorites() {
  favorites.set(parseFavorites(readNote(NOTE)));
}

function save(next: Favorites) {
  favorites.set(next);
  writeNote(NOTE, JSON.stringify({ version: VERSION, ...next }));
}

export function deleteFavorites() {
  favorites.set(none);
  writeNote(NOTE, null);
}

export function hasFavorites({ home, work, places, trips }: Favorites) {
  return Boolean(home || work || places.length || trips.length);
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
