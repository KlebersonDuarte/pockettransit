import { savePlace } from '../favorites/favorites';
import { lastingSpot } from '../favorites/lasting';
import type { Field, Spot } from '../state/navigation';
import { chooseSpot, navigation } from '../state/navigation';
import type { Messages } from '../text/messages';

export async function assignSpot(field: Field, spot: Spot, messages: Messages) {
  if (field === 'from' || field === 'to') {
    chooseSpot(field, spot);
    return;
  }
  savePlace(field, await lastingSpot(spot, messages));
  navigation.set(current => ({
    ...current,
    screens: current.screens.filter(
      ({ name }) => name !== 'search' && name !== 'pick',
    ),
  }));
}
