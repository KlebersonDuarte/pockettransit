import type { City, CityManifest, Failure } from '../core/transitCore';
import {
  downloadCity,
  failureOf,
  offerCity,
  openCity,
} from '../core/transitCore';
import { createStore } from '../state/store';

export type Offer = {
  manifest: CityManifest;
  receivedBytes: number;
  isMetered: boolean;
};

export type CityState =
  | { status: 'opening' }
  | { status: 'checking' }
  | { status: 'unavailable'; failure: Failure }
  | { status: 'offered'; offer: Offer; failure: Failure | null }
  | { status: 'downloading'; offer: Offer; percent: number }
  | { status: 'ready'; city: City };

export const cityState = createStore<CityState>({ status: 'opening' });

/** Opens the city of this phone, or finds out what there is to download. */
export async function startCity() {
  if (cityState.get().status !== 'opening') return;
  try {
    const city = await openCity();
    if (city) cityState.set({ status: 'ready', city });
    else await checkCity(null);
  } catch (error) {
    const failure = failureOf(error);
    if (failure === 'core_unavailable') {
      cityState.set({ status: 'unavailable', failure });
    } else {
      await checkCity(failure);
    }
  }
}

export async function checkCity(previous: Failure | null) {
  cityState.set({ status: 'checking' });
  try {
    const offer = await offerCity();
    cityState.set({ status: 'offered', offer, failure: previous });
  } catch (error) {
    cityState.set({ status: 'unavailable', failure: failureOf(error) });
  }
}

export async function startDownload() {
  const state = cityState.get();
  if (state.status !== 'offered') return;
  const { offer } = state;
  cityState.set({ status: 'downloading', offer, percent: 0 });
  try {
    const city = await downloadCity(percent =>
      cityState.set(current =>
        current.status === 'downloading' ? { ...current, percent } : current,
      ),
    );
    cityState.set({ status: 'ready', city });
  } catch (error) {
    const failure = failureOf(error);
    const latest = await offerCity().catch(() => offer);
    cityState.set({ status: 'offered', offer: latest, failure });
  }
}
