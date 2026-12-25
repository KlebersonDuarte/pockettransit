import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';
import { RAIL, useTheme } from '../theme/theme';

const VAULTS = [
  { x: 0, width: 44, height: 58 },
  { x: 44, width: 22, height: 30 },
  { x: 66, width: 30, height: 40 },
];
const TILE = { width: 96, height: 72 };

function vault(x: number, width: number, height: number, inset: number) {
  const left = x + inset;
  const right = x + width - inset;
  const top = TILE.height - 2 * (height - inset);
  return `M${left} ${TILE.height}Q${x + width / 2} ${top} ${right} ${
    TILE.height
  }Z`;
}

/** The fabric of the seats, with the vaults of the Pampulha church. */
export function SeatFabric() {
  const { colors, scheme } = useTheme();
  // A drawing of 100% keeps the old size when the phone turns.
  const [size, setSize] = useState({ width: 0, height: 0 });
  const isDark = scheme === 'dark';
  const cloth = isDark ? '#5C1645' : colors.structure;
  const thread = isDark ? '#8C3A6D' : '#A64A80';
  return (
    <View
      style={[StyleSheet.absoluteFill, { backgroundColor: cloth }]}
      onLayout={({ nativeEvent }) => setSize(nativeEvent.layout)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={size.width} height={size.height}>
        <Defs>
          <Pattern
            id="fabric"
            width={TILE.width}
            height={TILE.height}
            patternUnits="userSpaceOnUse"
          >
            <Rect width={TILE.width} height={TILE.height} fill={cloth} />
            {VAULTS.map(({ x, width, height }, index) => (
              <Path
                key={x}
                d={vault(x, width, height, 2)}
                fill={index === 1 ? RAIL : thread}
              />
            ))}
            {VAULTS.map(({ x, width, height }) => (
              <Path key={x} d={vault(x, width, height, 8)} fill={cloth} />
            ))}
          </Pattern>
        </Defs>
        <Rect width={size.width} height={size.height} fill="url(#fabric)" />
      </Svg>
    </View>
  );
}
