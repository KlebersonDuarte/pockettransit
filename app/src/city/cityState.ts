import type { City, Failure, Offer } from '../core/transitCore';
import { createStore } from '../state/store';

export type CityState =
  | { status: 'opening' }
  /** No city is open. */
  | { status: 'away'; failure: Failure | null }
  | { status: 'ready'; city: City };

export const cityState = createStore<CityState>({ status: 'opening' });

/** The city that the person is about to have. */
export type CityDownload = { city: string } & (
  | { step: 'checking' }
  | { step: 'failed'; failure: Failure }
  | { step: 'offered'; offer: Offer; failure: Failure | null }
  | { step: 'downloading'; offer: Offer; percent: number }
  | { step: 'opening' }
);

export const cityDownload = createStore<CityDownload | null>(null);
