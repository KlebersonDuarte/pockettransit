import {
  MOST_FAVORITES,
  deleteFavorites,
  favorites,
  hasFavorites,
  loadFavorites,
  parseFavorites,
  savePlace,
  togglePlace,
  toggleTrip,
} from '../src/favorites/favorites';
import NativeTransitCore from '../src/native/NativeTransitCore';

const core = jest.mocked(NativeTransitCore!);
const place = (name: string) => ({ name, lat: -19.9, lon: -43.9 });

const written = () => core.writeNote.mock.lastCall?.[1] ?? null;

beforeEach(() => {
  core.readNote.mockReturnValue(null);
  loadFavorites('vila');
});

it('comes back after the app closes', () => {
  savePlace('home', { ...place('Casa'), isHere: true });
  togglePlace(place('Escola'));
  toggleTrip({ from: place('A'), to: place('B') });
  const before = favorites.get();
  const note = written();
  favorites.reset();
  core.readNote.mockReturnValue(note);

  loadFavorites('vila');

  expect(favorites.get()).toEqual(before);
  expect(favorites.get().home).toEqual(place('Casa'));
});

it('keeps one entry of the same place', () => {
  togglePlace(place('Escola'));
  togglePlace(place('Escola'));
  expect(favorites.get().places).toEqual([]);
});

it('stops at the limit without losing the old ones', () => {
  for (let index = 0; index < MOST_FAVORITES; index++) {
    expect(togglePlace(place(`Lugar ${index}`))).toBe(true);
  }
  expect(togglePlace(place('Mais um'))).toBe(false);
  expect(favorites.get().places).toHaveLength(MOST_FAVORITES);
});

it.each([
  null,
  '',
  '{',
  '[]',
  '"text"',
  '{"version":3,"cities":{}}',
  '{"version":2,"cities":7}',
  '{"version":2,"cities":{"vila":null}}',
  '{"version":2,"cities":{"vila":{"places":{},"home":"x"}}}',
  '{"version":1}',
  '{"version":1,"places":{},"trips":"x","home":7}',
  '{"version":1,"places":[{"name":"x","lat":"1","lon":2},{"name":"y","lat":999,"lon":0},null]}',
])('ignores a damaged note: %s', note => {
  core.readNote.mockReturnValue(note);
  loadFavorites('vila');
  expect(favorites.get()).toEqual({
    home: null,
    work: null,
    places: [],
    trips: [],
  });
});

it('keeps the good entries of a note with a bad one', () => {
  const note = JSON.stringify({
    version: 1,
    places: [{ name: 1 }, place('Escola')],
  });
  expect(parseFavorites(note, 'vila').vila.places).toEqual([place('Escola')]);
});

it('deletes everything from the phone', () => {
  savePlace('home', place('Casa'));
  deleteFavorites();
  expect(favorites.get().home).toBeNull();
  expect(core.writeNote).toHaveBeenLastCalledWith('favorites', null);
});

it('gives the favorites of the first version to the city that opens', () => {
  core.readNote.mockReturnValue(
    JSON.stringify({ version: 1, home: place('Casa'), places: [], trips: [] }),
  );
  loadFavorites('vila');
  expect(favorites.get().home).toEqual(place('Casa'));
  togglePlace(place('Escola'));
  expect(JSON.parse(written()!)).toMatchObject({
    version: 2,
    cities: { vila: { home: place('Casa'), places: [place('Escola')] } },
  });
});

it('keeps the favorites of each city apart and deletes all together', () => {
  savePlace('home', place('Casa'));
  core.readNote.mockReturnValue(written());
  loadFavorites('aldeia');
  expect(favorites.get().home).toBeNull();
  savePlace('work', place('Loja'));
  core.readNote.mockReturnValue(written());
  loadFavorites('vila');
  expect(favorites.get()).toMatchObject({ home: place('Casa'), work: null });

  deleteFavorites();
  core.readNote.mockReturnValue(written());
  expect(hasFavorites()).toBe(false);
  expect(core.writeNote).toHaveBeenLastCalledWith('favorites', null);
});
