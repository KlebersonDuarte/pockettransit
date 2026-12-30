import type {
  City,
  Failure,
  InstalledCity,
  ListedCity,
} from '../core/transitCore';
import {
  deleteCity,
  downloadCity,
  failureOf,
  installedCities,
  listCities,
  offerCity,
  openCity,
} from '../core/transitCore';
import { loadFavorites } from '../favorites/favorites';
import { guide, isRunning } from '../guide/guideState';
import { currentScreen, goToStart, navigation } from '../state/navigation';
import { createStore } from '../state/store';
import { forgetPlan } from '../trip/plan';
import { cityDownload, cityState } from './cityState';
import { costsMore, forgetUpdate, isChangingCity } from './cityUpdate';

export type KnownCities = {
  installed: InstalledCity[];
  /** What the server offers, and nothing before it answers. */
  listed: ListedCity[];
  status: 'checking' | 'known' | Failure;
};

export const knownCities = createStore<KnownCities>({
  installed: [],
  listed: [],
  status: 'checking',
});

export function openName(): string | null {
  const state = cityState.get();
  return state.status === 'ready' ? state.city.manifest.city : null;
}

const isInstalled = (name: string) =>
  knownCities.get().installed.some(({ manifest }) => manifest.city === name);

async function readInstalled() {
  const installed = await installedCities();
  knownCities.set(known => ({ ...known, installed }));
  return installed;
}

/** What is on the phone appears first, because the server can take long. */
export async function readCities() {
  knownCities.set(known => ({ ...known, status: 'checking' }));
  try {
    await readInstalled();
    const listed = await listCities();
    knownCities.set(known => ({ ...known, listed, status: 'known' }));
  } catch (error) {
    knownCities.set(known => ({ ...known, status: failureOf(error) }));
  }
}

/** Without a city, a choice of one is no choice. */
export async function readFirstCities() {
  await readCities();
  const { installed, listed } = knownCities.get();
  if (openName() || cityDownload.get()) return;
  if (!installed.length && listed.length === 1) await askCity(listed[0].city);
}

export async function startCity() {
  if (cityState.get().status !== 'opening') return;
  try {
    const installed = await readInstalled();
    const chosen = installed.find(({ isChosen }) => isChosen) ?? installed[0];
    if (chosen) return await showCity(chosen.manifest.city);
  } catch (error) {
    const failure = failureOf(error);
    if (failure === 'core_unavailable') {
      cityState.set({ status: 'away', failure });
      return;
    }
  }
  cityState.set({ status: 'away', failure: null });
  await readFirstCities();
}

function enter(city: City) {
  const { city: name } = city.manifest;
  if (openName() !== name) {
    loadFavorites(name);
    forgetPlan();
    forgetUpdate();
    goToStart();
  }
  cityDownload.set(null);
  cityState.set({ status: 'ready', city });
}

async function showCity(name: string) {
  cityDownload.set({ city: name, step: 'opening' });
  try {
    enter(await openCity(name));
  } catch (error) {
    const failure = failureOf(error);
    if (!openName()) {
      const isFatal = failure === 'core_unavailable';
      cityState.set({ status: 'away', failure: isFatal ? failure : null });
    }
    if (failure === 'damaged') await askCity(name, failure);
    else cityDownload.set({ city: name, step: 'failed', failure });
  }
}

let lastAsked = 0;

/** Finds out what there is to download. */
async function askCity(name: string, previous: Failure | null = null) {
  const turn = ++lastAsked;
  cityDownload.set({ city: name, step: 'checking' });
  const isWanted = () => turn === lastAsked && isChecking(name);
  try {
    const offer = await offerCity(name);
    if (!isWanted()) return;
    cityDownload.set({ city: name, step: 'offered', offer, failure: previous });
  } catch (error) {
    if (!isWanted()) return;
    cityDownload.set({ city: name, step: 'failed', failure: failureOf(error) });
  }
}

function isChecking(name: string): boolean {
  const current = cityDownload.get();
  return current?.city === name && current.step === 'checking';
}

/** Returns false when another download has to end first. */
export function chooseCity(name: string): boolean {
  if (isChangingCity()) return false;
  if (name === openName()) goToStart();
  else if (isInstalled(name)) showCity(name);
  else if (!isChecking(name)) askCity(name);
  return true;
}

export function forgetChoice() {
  if (!isChangingCity()) cityDownload.set(null);
}

export async function repairCity(name: string) {
  cityState.set({ status: 'away', failure: null });
  await askCity(name, 'damaged');
}

/**
 * The new city opens only for somebody who still waits for it. Returns whether
 * it stayed closed.
 */
export async function startDownload(): Promise<boolean> {
  const asked = cityDownload.get();
  if (asked?.step !== 'offered' || isChangingCity()) return false;
  const { city, offer } = asked;
  cityDownload.set({ city, step: 'downloading', offer, percent: 0 });
  try {
    const latest = await offerCity(city);
    if (costsMore(latest, offer)) {
      cityDownload.set({ city, step: 'offered', offer: latest, failure: null });
      return false;
    }
    await downloadCity(city, percent =>
      cityDownload.set(current =>
        current?.step === 'downloading' ? { ...current, percent } : current,
      ),
    );
  } catch (error) {
    const failure = failureOf(error);
    const latest = await offerCity(city).catch(() => offer);
    cityDownload.set({ city, step: 'offered', offer: latest, failure });
    return false;
  }
  await readInstalled().catch(() => undefined);
  const isWaiting =
    !openName() || currentScreen(navigation.get()).name === 'cities';
  if (isWaiting) {
    await showCity(city);
    return false;
  }
  cityDownload.set(null);
  return true;
}

/** Returns why the city is still there. */
export async function removeCity(name: string): Promise<Failure | null> {
  const isOpen = name === openName();
  if (isOpen && isRunning(guide.get())) return 'trip_running';
  cityDownload.set(null);
  // The map stops reading the files before they disappear.
  if (isOpen) cityState.set({ status: 'opening' });
  try {
    await deleteCity(name);
    await readInstalled();
    return null;
  } catch (error) {
    return failureOf(error);
  } finally {
    if (isOpen) startCity();
  }
}
