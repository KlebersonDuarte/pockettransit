import { existsSync } from 'fs';
import { join } from 'path';
import { cityMapStyle } from '../src/map/cityMapStyle';

const ASSETS = join(__dirname, '../android/app/src/main/assets');
const MAP_PATH = '/data/user/0/app/files/cities/bh/map.pmtiles';

describe.each(['light', 'dark'] as const)('%s map style', scheme => {
  const style = cityMapStyle(MAP_PATH, scheme, 'pt');

  it('never points to the internet', () => {
    expect(JSON.stringify(style)).not.toMatch(/https?:/);
  });

  it('reads the map from the phone', () => {
    expect(style.sources.city).toMatchObject({
      url: `pmtiles://file://${MAP_PATH}`,
    });
  });

  it('shows landmarks instead of shops', () => {
    const pois = style.layers.find(layer => layer.id === 'pois');
    const filter = JSON.stringify(
      (pois as { filter: unknown[] } | undefined)?.filter[1],
    );

    expect(filter).toContain('station');
    expect(filter).not.toMatch(/post_office|building|supermarket/);
  });

  it('uses icons that are inside the app', () => {
    const sprite = (style.sprite as string).replace('asset://', '');
    for (const file of ['.json', '.png', '@2x.json', '@2x.png']) {
      expect(existsSync(join(ASSETS, sprite + file))).toBe(true);
    }
  });

  it('uses letters that are inside the app', () => {
    const fonts = new Set(
      JSON.stringify(style.layers).match(/Noto Sans (Regular|Medium|Italic)/g),
    );
    expect(fonts.size).toBe(3);
    for (const font of fonts) {
      for (const range of ['0-255', '256-511', '8192-8447']) {
        expect(
          existsSync(join(ASSETS, 'map/fonts', font, `${range}.pbf`)),
        ).toBe(true);
      }
    }
  });
});
