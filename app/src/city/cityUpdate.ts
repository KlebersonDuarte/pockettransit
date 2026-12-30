import { cityMoment } from '../core/clock';
import type { Failure, Offer } from '../core/transitCore';
import {
  cancelDownload,
  downloadCity,
  failureOf,
  missingBytes,
  offerCity,
  openCity,
} from '../core/transitCore';
import { forgetNumbers } from '../state/navigation';
import { createStore } from '../state/store';
import { forgetPlan } from '../trip/plan';
import { cityDownload, cityState } from './cityState';

const QUIET_MILLIS = 6 * 60 * 60 * 1000;

export type CityUpdate =
  | { status: 'none' }
  | { status: 'tooNew' }
  | {
      status: 'offered';
      offer: Offer;
      hasEnded: boolean;
      failure: Failure | null;
    }
  | { status: 'downloading'; percent: number };

export const cityUpdate = createStore<CityUpdate>({ status: 'none' });
let lastCheck = -Infinity;

export function forgetLastCheck() {
  lastCheck = -Infinity;
}

let isPaused = false;

export function pauseDownload() {
  isPaused = true;
  cancelDownload();
}

/** The last offer, or null when the person agreed with it and still waits. */
export async function offerAgain(
  name: string,
  shown: Offer,
): Promise<Offer | null> {
  isPaused = false;
  const latest = await offerCity(name);
  return isPaused || costsMore(latest, shown) ? latest : null;
}

const isBusy = () => cityUpdate.get().status === 'downloading';

/** One download at a time, because they share the progress and the pause. */
export function isChangingCity(): boolean {
  const step = cityDownload.get()?.step;
  return isBusy() || step === 'downloading' || step === 'opening';
}

export function forgetUpdate() {
  cityUpdate.set({ status: 'none' });
  forgetLastCheck();
}

function openName(): string | null {
  const state = cityState.get();
  return state.status === 'ready' ? state.city.manifest.city : null;
}

async function askOffer(failure: Failure | null): Promise<CityUpdate> {
  const name = openName();
  if (!name) return { status: 'none' };
  const offer = await offerCity(name);
  const state = cityState.get();
  if (!offer.isUpdate || state.status !== 'ready' || openName() !== name) {
    return { status: 'none' };
  }
  const { manifest, timeZone } = state.city;
  const today = cityMoment(timeZone, new Date()).day;
  return {
    status: 'offered',
    offer,
    hasEnded: manifest.lastDay < today,
    failure,
  };
}

/** The person agreed with a size and a network, and both can change before the touch. */
function costsMore(latest: Offer, shown: Offer): boolean {
  return (
    (latest.isMetered && !shown.isMetered) ||
    missingBytes(latest) > missingBytes(shown)
  );
}

/** The city works without this, so a check that fails says nothing. */
export async function checkUpdate() {
  const now = Date.now();
  if (isBusy() || Math.abs(now - lastCheck) < QUIET_MILLIS) return;
  lastCheck = now;
  try {
    const found = await askOffer(null);
    if (!isBusy()) cityUpdate.set(found);
  } catch (error) {
    const failure = failureOf(error);
    if (failure === 'offline') forgetLastCheck();
    if (failure === 'newer_version' && !isBusy()) {
      cityUpdate.set({ status: 'tooNew' });
    }
  }
}

/** Returns whether the city changed. */
export async function startUpdate(): Promise<boolean> {
  const shown = cityUpdate.get();
  const name = openName();
  if (shown.status !== 'offered' || !name || isChangingCity()) return false;
  isPaused = false;
  cityUpdate.set({ status: 'downloading', percent: 0 });
  try {
    const latest = await askOffer(null);
    if (
      latest.status !== 'offered' ||
      isPaused ||
      costsMore(latest.offer, shown.offer)
    ) {
      cityUpdate.set(latest);
      return false;
    }
    await downloadCity(name, percent =>
      cityUpdate.set(current =>
        current.status === 'downloading' ? { ...current, percent } : current,
      ),
    );
    const city = await openCity(name);
    forgetPlan();
    forgetNumbers();
    cityState.set({ status: 'ready', city });
    cityUpdate.set({ status: 'none' });
    return true;
  } catch (error) {
    const failure = failureOf(error);
    cityUpdate.set(
      await askOffer(failure).catch((): CityUpdate => ({ ...shown, failure })),
    );
    return false;
  }
}
