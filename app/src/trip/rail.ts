import type { Line } from '../core/answers';
import type { Piece } from './journeys';

export const LOW = 34;
export const HIGH = 14;
const BEND = 13;
const LEAST_WALK = 30;
const PLATE_MARGIN = 26;

export type RailItem =
  | { kind: 'walk'; x: number; width: number; y: number }
  | { kind: 'ride'; x: number; width: number; y: number; line: Line };

export function plateWidth(number: string, fontScale: number): number {
  return Math.max(34, number.length * 10.5 * fontScale + 16);
}

/**
 * Places each piece of the trip along the handrail. Returns nothing when the
 * plates of the lines do not fit on it.
 */
export function layoutRail(
  pieces: Piece[],
  width: number,
  fontScale: number,
): RailItem[] | null {
  const shown = pieces.filter(piece => piece.kind !== 'wait');
  const least = shown.map(piece =>
    piece.kind === 'ride'
      ? plateWidth(piece.ride.line.number, fontScale) + PLATE_MARGIN
      : LEAST_WALK,
  );
  const spare = width - least.reduce((sum, value) => sum + value, 0);
  if (spare < 0) return null;
  const weights = shown.map(piece => piece.seconds + 60);
  const total = weights.reduce((sum, weight) => sum + weight, 0);

  let x = 0;
  let isLow = true;
  return shown.map((piece, index) => {
    const share = least[index] + (spare * weights[index]) / total;
    const start = x;
    x += share;
    if (piece.kind === 'ride') {
      isLow = !isLow;
      const y = isLow ? LOW : HIGH;
      return { kind: 'ride', x: start, width: share, y, line: piece.ride.line };
    }
    return { kind: 'walk', x: start, width: share, y: isLow ? LOW : HIGH };
  });
}

/** The tube of the rides. It bends where one ride follows another. */
export function tubePath(items: RailItem[]): string {
  let path = '';
  items.forEach((item, index) => {
    if (item.kind !== 'ride') return;
    const previous = items[index - 1];
    const next = items[index + 1];
    const end = item.x + item.width - (next?.kind === 'ride' ? BEND : 0);
    if (previous?.kind === 'ride') {
      const middle = item.x;
      path +=
        `C${middle} ${previous.y} ${middle} ${item.y} ` +
        `${item.x + BEND} ${item.y}`;
    } else {
      path += `M${item.x} ${item.y}`;
    }
    path += `L${end} ${item.y}`;
  });
  return path;
}

/** Aubergine or white, whichever reads better over the color of the line. */
export function inkOver(color: string): string {
  const channel = (start: number) => {
    const part = Number.parseInt(color.slice(start, start + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  };
  const light = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return light > 0.2 ? '#2E1030' : '#FFFFFF';
}
