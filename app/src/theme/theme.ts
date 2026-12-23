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
  },
  dark: {
    background: '#2E1030',
    sheet: '#4A2150',
    text: '#F6E6EA',
    structure: '#EFA3CB',
    stop: '#FF6B7D',
    onStop: '#2E1030',
    stopEdge: '#B83A4C',
  },
};

export const RAIL = '#FF7F2A';
export const RAIL_OUTLINE = '#2E1030';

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
  figure: { ...display(850, 110), fontSize: 46, lineHeight: 52 },
  title: { ...display(700), fontSize: 20, lineHeight: 26 },
  distance: { ...display(600, 90), fontSize: 22, lineHeight: 28 },
  body: { ...reading(400), fontSize: 16, lineHeight: 23 },
  button: { ...reading(700), fontSize: 17, lineHeight: 24 },
  credit: { ...reading(500), fontSize: 12, lineHeight: 16 },
} satisfies Record<string, TextStyle>;
