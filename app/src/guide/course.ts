import type { Point, RideDetails, TripOption } from '../core/answers';
import type { Spot } from '../state/navigation';
import { estimatedEnds, ridesOf } from '../trip/journeys';

export type CourseStop = Point & {
  name: string;
  second: number;
  isEstimated: boolean;
};

export type CourseRide = {
  line: string;
  color: string;
  headsign: string;
  stops: CourseStop[];
  path: [number, number][];
};

/** All that a guided trip needs. The phone keeps it until the trip ends. */
export type Course = {
  day: string;
  timeZone: string;
  origin: Point & { name: string };
  rides: CourseRide[];
  destination: Point & { name: string };
  arrival: number;
  isArrivalEstimated: boolean;
};

export function courseRides(
  option: TripOption,
  details: RideDetails[],
): CourseRide[] {
  return ridesOf(option).map((ride, index) => {
    const { stops, path } = details[index];
    return {
      line: ride.line.number,
      color: ride.line.color,
      headsign: ride.headsign || ride.line.name,
      stops: stops.map(({ name, lat, lon, seconds, isEstimated }) => ({
        name,
        lat,
        lon,
        second: ride.departure + seconds - stops[0].seconds,
        isEstimated,
      })),
      path: path.length > 1 ? path : stops.map(({ lat, lon }) => [lon, lat]),
    };
  });
}

type Plan = {
  option: TripOption;
  details: RideDetails[];
  from: Spot;
  to: Spot;
  day: string;
  timeZone: string;
};

export function courseOf(plan: Plan): Course {
  const { option, details, from, to, day, timeZone } = plan;
  const place = ({ name, lat, lon }: Spot) => ({ name, lat, lon });
  return {
    day,
    timeZone,
    origin: place(from),
    rides: courseRides(option, details),
    destination: place(to),
    arrival: option.arrival,
    isArrivalEstimated: estimatedEnds(option).arrival,
  };
}

function away(a: Point, b: Point): number {
  const shrink = Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(b.lat - a.lat, (b.lon - a.lon) * shrink);
}

/** Where each stop is on the rail, from 0 to 1. */
export function placesOnRail(stops: Point[]): number[] {
  let total = 0;
  const travelled = stops.map((stop, index) => {
    if (index > 0) total += away(stops[index - 1], stop);
    return total;
  });
  return travelled.map(meters => (total ? meters / total : 0));
}

/** The point of the path after a part of it, from 0 to 1. */
export function pointOnPath(path: [number, number][], part: number): Point {
  const points = path.map(([lon, lat]) => ({ lat, lon }));
  const places = placesOnRail(points);
  const next = Math.max(
    1,
    places.findIndex(place => place >= part),
  );
  const start = places[next - 1];
  const share = Math.min(1, (part - start) / (places[next] - start || 1));
  const [a, b] = [points[next - 1], points[next]];
  return {
    lat: a.lat + (b.lat - a.lat) * share,
    lon: a.lon + (b.lon - a.lon) * share,
  };
}
