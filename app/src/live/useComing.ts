import { useEffect, useMemo, useState } from 'react';
import type {
  ApproachingBus,
  Line,
  Moment,
  Point,
  RideStep,
  TripOption,
} from '../core/answers';
import { cityMoment, secondsBetween } from '../core/clock';
import type { City } from '../core/transitCore';
import { comingBuses } from '../core/transitCore';
import { ridesOf } from '../trip/journeys';
import type { LiveLines } from './useLiveLines';
import { serverSecond, useLiveLines } from './useLiveLines';

const EARLIEST_SECONDS = 3_600;
const OLDEST_SECONDS = 300;

export type ComingBus = ApproachingBus &
  Point & {
    line: Line;
    at: number;
    /** Seconds since the city saw it, when this phone was on for `readAt`. */
    age: number;
    readAt: number;
  };

type Trip = { option: TripOption; day: string };
type Found = { rides: RideStep[]; buses: ComingBus[][] };

const NOBODY: ComingBus[][] = [];

export function ageOf({ age, readAt }: ComingBus): number {
  return Math.max(0, age + (performance.now() - readAt) / 1000);
}

/** The buses that come to the stop of each ride of a trip that leaves soon. */
export function useComing(
  city: City,
  trip: Trip | null,
  now: Moment,
): { coming: ComingBus[][]; clockAhead: number } {
  const option = trip?.option;
  const rides = useMemo(() => (option ? ridesOf(option) : []), [option]);
  const second = trip ? secondsBetween({ day: trip.day, second: 0 }, now) : 0;
  const isNear = (ride: RideStep) =>
    ride.departure - EARLIEST_SECONDS <= second && second < ride.arrival;
  const live = useLiveLines(
    city.manifest.city,
    rides.filter(isNear).map(ride => ride.line.number),
  );
  const [found, setFound] = useState<Found | null>(null);

  useEffect(() => {
    let isCurrent = true;
    Promise.all(
      rides.map(ride => comingOf(ride, live, city.timeZone).catch(() => [])),
    ).then(buses => isCurrent && setFound({ rides, buses }));
    return () => {
      isCurrent = false;
    };
  }, [rides, live, city.timeZone]);

  useEffect(() => {
    const ages = found?.buses.flat().map(ageOf) ?? [];
    if (!ages.length) return;
    const timer = setTimeout(
      () => setFound(found && { ...found, buses: found.buses.map(withoutOld) }),
      (OLDEST_SECONDS - Math.max(...ages)) * 1000 + 50,
    );
    return () => clearTimeout(timer);
  }, [found]);
  const coming = found?.rides === rides ? found.buses : NOBODY;
  return { coming, clockAhead: live.clock.ahead };
}

function withoutOld(buses: ComingBus[]): ComingBus[] {
  return buses.filter(bus => ageOf(bus) < OLDEST_SECONDS);
}

async function comingOf(
  ride: RideStep,
  live: LiveLines,
  timeZone: string,
): Promise<ComingBus[]> {
  const vehicles = live.vehicles[ride.line.number] ?? [];
  if (!vehicles.length) return [];
  const seen = new Map(vehicles.map(bus => [bus.vehicle, bus]));
  const coming = await comingBuses(
    ride,
    vehicles.map(({ vehicle, trip, lat, lon, at }) => ({
      vehicle,
      trip,
      lat,
      lon,
      second: cityMoment(timeZone, new Date(at * 1000)).second,
    })),
  );
  const [now, readAt] = [serverSecond(live), performance.now()];
  return withoutOld(
    coming.map(bus => {
      const { lat, lon, at } = seen.get(bus.vehicle)!;
      return { ...bus, lat, lon, line: ride.line, at, age: now - at, readAt };
    }),
  );
}
