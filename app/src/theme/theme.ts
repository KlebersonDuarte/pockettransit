import type { TextStyle } from 'react-native';
import { useColorScheme } from 'react-native';

export type Scheme = 'light' | 'dark';

const palettes = {
  light: {
    background: '#F6E6EA',
    sheet: '#FFFAFB',
    text: '#2E1030',
    structure: '#7A1F58',
    stop: '#C8102E',
    onStop: '#FFFFFF',
    stopEdge: '#8E0A20',
    line: '#E3C9D2',
    quiet: '#6B4A66',
    pressed: '#F6E6EA',
    live: '#00705F',
    onLive: '#FFFFFF',
  },
  dark: {
    background: '#2E1030',
    sheet: '#4A2150',
    text: '#F6E6EA',
    structure: '#EFA3CB',
    stop: '#FF6B7D',
    onStop: '#2E1030',
    stopEdge: '#B83A4C',
    line: '#6D4872',
    quiet: '#D9BFD6',
    pressed: '#5C3A61',
    live: '#5CCDB6',
    onLive: '#2E1030',
  },
};

export const RAIL = '#FF7F2A';
export const RAIL_OUTLINE = '#2E1030';
export const RAIL_SHINE = '#FFC59B';
export const METAL = '#D9CFD8';

export type Colors = (typeof palettes)['light'];

export function colorsFor(scheme: Scheme): Colors {
  return palettes[scheme];
}

export function useTheme(): { scheme: Scheme; colors: Colors } {
  const scheme: Scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { scheme, colors: colorsFor(scheme) };
}

const display = (weight: number, width = 100): TextStyle => ({
  fontFamily: 'Anybody',
  fontVariationSettings: `'wght' ${weight}, 'wdth' ${width}`,
});

const reading = (weight: number): TextStyle => ({
  fontFamily: 'AtkinsonHyperlegibleNext',
  fontVariationSettings: `'wght' ${weight}`,
});

export const type = {
  city: { ...display(850, 125), fontSize: 40, lineHeight: 44 },
  question: { ...display(780, 112), fontSize: 26, lineHeight: 32 },
  figure: { ...display(800, 100), fontSize: 28, lineHeight: 34 },
  title: { ...display(700), fontSize: 20, lineHeight: 26 },
  sign: { ...display(800, 88), fontSize: 24, lineHeight: 29 },
  time: { ...display(650, 92), fontSize: 18, lineHeight: 24 },
  plate: { ...display(800, 82), fontSize: 16, lineHeight: 20 },
  wheel: { ...display(700, 100), fontSize: 30, lineHeight: 48 },
  strong: { ...reading(700), fontSize: 17, lineHeight: 23 },
  body: { ...reading(400), fontSize: 16, lineHeight: 23 },
  button: { ...reading(700), fontSize: 17, lineHeight: 24 },
  small: { ...reading(450), fontSize: 14, lineHeight: 20 },
  credit: { ...reading(500), fontSize: 12, lineHeight: 16 },
} satisfies Record<string, TextStyle>;
