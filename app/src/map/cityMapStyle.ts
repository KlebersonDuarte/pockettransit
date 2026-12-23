import type {
  FilterSpecification,
  StyleSpecification,
} from '@maplibre/maplibre-react-native';
import { DARK, LIGHT, layers } from '@protomaps/basemaps';
import type { Flavor } from '@protomaps/basemaps';
import type { Scheme } from '../theme/theme';

const flavors: Record<Scheme, Flavor> = {
  light: {
    ...LIGHT,
    background: '#F1E4E8',
    earth: '#F7ECEF',
    buildings: '#EBD8DE',
    pedestrian: '#F2E3E7',
    school: '#F3E3EE',
    hospital: '#F8DDDD',
    park_a: '#D6E6CC',
    park_b: '#C9DEBD',
    wood_a: '#CFE2C4',
    wood_b: '#C3DAB6',
    water: '#B9DADF',
    other: '#FFFFFF',
    minor_a: '#FFFFFF',
    minor_b: '#FFFFFF',
    link: '#FFFFFF',
    major: '#FFFFFF',
    highway: '#FFFFFF',
    minor_casing: '#E4CFD6',
    major_casing_late: '#DDC2CC',
    highway_casing_late: '#D3B2BF',
    roads_label_minor: '#6B4A66',
    roads_label_major: '#4E2A4C',
    subplace_label: '#7A1F58',
    city_label: '#2E1030',
  },
  dark: {
    ...DARK,
    background: '#241026',
    earth: '#2B132E',
    buildings: '#3A1D3E',
    pedestrian: '#331837',
    school: '#38193D',
    hospital: '#45202E',
    park_a: '#24372D',
    park_b: '#29402F',
    wood_a: '#22352B',
    wood_b: '#273C2E',
    water: '#173A45',
    other: '#4B2C50',
    minor_a: '#4B2C50',
    minor_b: '#4B2C50',
    link: '#5C3A61',
    major: '#5C3A61',
    highway: '#6D4872',
    roads_label_minor: '#CDB4CB',
    roads_label_minor_halo: '#2B132E',
    roads_label_major: '#E6D2E2',
    roads_label_major_halo: '#2B132E',
    subplace_label: '#EFA3CB',
    subplace_label_halo: '#2B132E',
    city_label: '#F6E6EA',
    city_label_halo: '#2B132E',
  },
};

const LANDMARKS = [
  'park',
  'garden',
  'peak',
  'zoo',
  'aerodrome',
  'station',
  'ferry_terminal',
  'stadium',
  'university',
  'library',
  'townhall',
  'museum',
  'theatre',
];

function passengerLayers(scheme: Scheme, language: string) {
  return layers('city', flavors[scheme], { lang: language })
    .filter(layer => layer.id !== 'places_locality')
    .map(layer =>
      layer.id === 'pois' && 'filter' in layer
        ? {
            ...layer,
            filter: [
              'all',
              ['in', ['get', 'kind'], ['literal', LANDMARKS]],
              layer.filter,
            ] as FilterSpecification,
          }
        : layer,
    );
}

export function cityMapStyle(
  mapPath: string,
  scheme: Scheme,
  language: string,
): StyleSpecification {
  return {
    version: 8,
    glyphs: 'asset://map/fonts/{fontstack}/{range}.pbf',
    sprite: `asset://map/sprites/${scheme}`,
    sources: {
      city: {
        type: 'vector',
        url: `pmtiles://file://${mapPath}`,
        attribution: '© OpenStreetMap',
      },
    },
    layers: passengerLayers(scheme, language),
  };
}
