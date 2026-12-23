import { nearestStop } from '../core/transitCore';
import type { Spot } from '../state/navigation';
import type { Messages } from '../text/messages';

/** "My location" means nothing tomorrow, so it is saved with the stop nearby. */
export async function lastingSpot(
  spot: Spot,
  messages: Messages,
): Promise<Spot> {
  if (!spot.isHere) return spot;
  const { lat, lon } = spot;
  const stop = await nearestStop(spot).catch(() => null);
  const name = stop ? messages.near(stop.name) : messages.mapPoint;
  return { name, lat, lon };
}
