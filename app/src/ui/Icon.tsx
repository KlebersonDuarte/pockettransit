import Svg, { Path } from 'react-native-svg';
import type { PlaceKind } from '../core/answers';

const shapes = {
  back: 'M14.5 5 7.5 12l7 7',
  close: 'M6 6l12 12M18 6 6 18',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.4 15.4 20.5 20.5',
  here: 'M12 6.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4',
  point:
    'M12 21c4.4-4.6 6.5-8.1 6.5-11a6.5 6.5 0 1 0-13 0c0 2.9 2.1 6.4 6.5 11M12 7.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4',
  home: 'M4 11.5 12 4.5l8 7M6.5 10v9.5h11V10M10.5 19.5v-5h3v5',
  work: 'M4 8.5h16v10.5H4zM9 8.5V5.5h6v3M4 13h16',
  star: 'M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z',
  swap: 'M8 19.5v-15M4.5 8 8 4.5 11.5 8M16 4.5v15M12.5 16l3.5 3.5 3.5-3.5',
  clock: 'M12 3.8a8.2 8.2 0 1 0 0 16.4 8.2 8.2 0 0 0 0-16.4M12 7.5v4.9l3.3 2',
  bus: 'M5.5 5h13v12h-13zM5.5 12h13M8.5 17v2.5M15.5 17v2.5M8.6 14.6h.01M15.4 14.6h.01',
  street: 'M8.5 4 5 20M15.5 4 19 20M12 5v2.5M12 11v2.5M12 17v2.5',
  neighbourhood:
    'M4 19.5V11l4.5-3.5L13 11v8.5M13 19.5V6.5h7v13M3 19.5h18M16.5 10h.01M16.5 14h.01M8.5 14h.01',
  health: 'M9.5 4.5h5v5h5v5h-5v5h-5v-5h-5v-5h5z',
  education: 'M2.5 9.5 12 5l9.5 4.5L12 14zM6.5 11.5v5c3 2.3 8 2.3 11 0v-5',
  culture: 'M4 19.5h16M5 9.5h14L12 4.5zM7 9.5v7M12 9.5v7M17 9.5v7',
  nature:
    'M12 20.5v-7M12 3.5c-3.6 0-6 2.5-6 5.5s2.4 5 6 5 6-2 6-5-2.4-5.5-6-5.5',
  shopping: 'M5.5 8.5h13l1 11.5h-15zM9 8.5V7a3 3 0 0 1 6 0v1.5',
  food: 'M7 4v16M4.5 4v5a2.5 2.5 0 0 0 5 0V4M16.5 20v-7M16.5 13c-2 0-3-2-3-4.5S15 4 16.5 4z',
  info: 'M12 3.8a8.2 8.2 0 1 0 0 16.4 8.2 8.2 0 0 0 0-16.4M12 11v5M12 7.9h.01',
  wheelchair:
    'M10.5 5.2h.01M10.5 8.5v5h5l2 4.5M10.5 10.5h4M8 11.2a4.8 4.8 0 1 0 6.2 6',
  more: 'M5 9l7 7 7-7',
  document: 'M6.5 3.5H14l4 4v13H6.5zM14 3.5v4h4M9.5 12h5.5M9.5 15.5h5.5',
  download: 'M12 4v11M7 10.5l5 5 5-5M4.5 19.5h15',
  trash: 'M5 7.5h14M9 7.5V5h6v2.5M7 7.5l.8 12h8.4l.8-12M10.5 11v5M13.5 11v5',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5h4M12 5V3.2',
  eye: 'M2.5 12C5 7.8 8.2 5.8 12 5.8s7 2 9.5 6.2c-2.5 4.2-5.7 6.2-9.5 6.2S5 16.2 2.5 12M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6',
};

export type IconName = keyof typeof shapes;

type Props = {
  name: IconName;
  color: string;
  size?: number;
  isFilled?: boolean;
};

export function Icon({ name, color, size = 24, isFilled = false }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={shapes[name]}
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={isFilled ? color : 'none'}
      />
    </Svg>
  );
}

const kinds: Record<PlaceKind, IconName> = {
  stop: 'bus',
  street: 'street',
  neighbourhood: 'neighbourhood',
  transport: 'bus',
  health: 'health',
  education: 'education',
  culture: 'culture',
  nature: 'nature',
  shopping: 'shopping',
  food: 'food',
  other: 'point',
};

export const iconOf = (kind: PlaceKind): IconName => kinds[kind];
