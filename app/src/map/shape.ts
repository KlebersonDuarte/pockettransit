import type { Point, RideDetails, TripOption } from '../core/answers';
import type { Spot } from '../state/navigation';
import { isRide } from '../trip/journeys';

export type Position = [number, number];

type Plate = {
  number: string;
  color: string;
  at: Position;
  /** Too little space on the tube: the plate stands above it. */
  isRaised: boolean;
};

export type TripShape = {
  tubes: Position[][];
  walks: Position[][];
  joints: Position[];
  stops: Position[];
  plates: Plate[];
};

const SHORT_PART = 0.3;

const positionOf = ({ lat, lon }: Point): Position => [lon, lat];

export function shapeOf(
  option: TripOption,
  rides: RideDetails[],
  from: Spot,
  to: Spot,
): TripShape {
  const shape: TripShape = {
    tubes: [],
    walks: [],
    joints: [],
    stops: [],
    plates: [],
  };
  let ride = 0;
  for (const step of option.steps) {
    if (!isRide(step)) {
      shape.walks.push([
        positionOf(step.from ?? from),
        positionOf(step.to ?? to),
      ]);
      continue;
    }
    const { path, stops } = rides[ride++];
    const ends = [positionOf(step.from), positionOf(step.to)];
    const tube = path.length > 1 ? path : ends;
    shape.tubes.push(tube);
    shape.joints.push(...ends);
    shape.stops.push(...stops.slice(1, -1).map(positionOf));
    shape.plates.push({
      number: step.line.number,
      color: step.line.color,
      at: tube[Math.floor(tube.length / 2)],
      isRaised: false,
    });
  }
  const whole = spanOf([...shape.tubes, ...shape.walks].flat());
  shape.plates.forEach((plate, index) => {
    plate.isRaised = spanOf(shape.tubes[index]) < whole * SHORT_PART;
  });
  return shape;
}

export type Bounds = [number, number, number, number];

export function boundsOf(positions: Position[]): Bounds {
  const lons = positions.map(([lon]) => lon);
  const lats = positions.map(([, lat]) => lat);
  return [
    Math.min(...lons),
    Math.min(...lats),
    Math.max(...lons),
    Math.max(...lats),
  ];
}

function spanOf(positions: Position[]): number {
  const [west, south, east, north] = boundsOf(positions);
  return Math.hypot(east - west, north - south);
}

const lengthOf = (path: Position[]) =>
  path
    .slice(1)
    .reduce(
      (sum, [lon, lat], index) =>
        sum + Math.hypot(lon - path[index][0], lat - path[index][1]),
      0,
    );

/** The first part of the paths, from 0 to 1, one after the other. */
export function partOf(paths: Position[][], part: number): Position[][] {
  if (part >= 1) return paths;
  let left = paths.reduce((sum, path) => sum + lengthOf(path), 0) * part;
  const drawn: Position[][] = [];
  for (const path of paths) {
    const points: Position[] = [path[0]];
    for (let index = 1; index < path.length && left > 0; index++) {
      const [lon, lat] = points[points.length - 1];
      const [nextLon, nextLat] = path[index];
      const length = Math.hypot(nextLon - lon, nextLat - lat);
      const share = length > left ? left / length : 1;
      points.push([
        lon + (nextLon - lon) * share,
        lat + (nextLat - lat) * share,
      ]);
      left -= length;
    }
    if (points.length > 1) drawn.push(points);
    if (left <= 0) break;
  }
  return drawn;
}

export function linesOf(paths: Position[][]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: paths.map(coordinates => ({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates },
    })),
  };
}

export function pointsOf(positions: Position[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: positions.map(coordinates => ({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Point', coordinates },
    })),
  };
}
