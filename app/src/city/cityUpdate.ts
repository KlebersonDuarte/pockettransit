import { cityMoment } from '../core/clock';
import type { Failure, Offer } from '../core/transitCore';
import { downloadCity, failureOf, offerCity } from '../core/transitCore';
import { forgetNumbers } from '../state/navigation';
import { createStore } from '../state/store';
import { forgetPlan } from '../trip/plan';
import { cityState } from './cityState';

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

const isBusy = () => cityUpdate.get().status === 'downloading';

async function askOffer(failure: Failure | null): Promise<CityUpdate> {
  const offer = await offerCity();
  const state = cityState.get();
  if (!offer.isUpdate || state.status !== 'ready') return { status: 'none' };
  const { manifest, timeZone } = state.city;
  const today = cityMoment(timeZone, new Date()).day;
  return {
    status: 'offered',
    offer,
    hasEnded: manifest.lastDay < today,
    failure,
  };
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
  if (shown.status !== 'offered') return false;
  cityUpdate.set({ status: 'downloading', percent: 0 });
  try {
    const latest = await askOffer(null);
    const costsMore =
      latest.status === 'offered' &&
      latest.offer.isMetered &&
      !shown.offer.isMetered;
    if (latest.status !== 'offered' || costsMore) {
      cityUpdate.set(latest);
      return false;
    }
    const city = await downloadCity(percent =>
      cityUpdate.set(current =>
        current.status === 'downloading' ? { ...current, percent } : current,
      ),
    );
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
