import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import {
  METAL,
  RAIL,
  RAIL_OUTLINE,
  RAIL_SHINE,
  useTheme,
} from '../theme/theme';
import { useLayout } from '../ui/useLayout';
import type { Piece } from './journeys';
import { LinePlate } from './LinePlate';
import type { RailItem } from './rail';
import { HIGH, layoutRail, tubePath } from './rail';

const HEIGHT = 58;
const EDGE = 9;
const STRAP_SPACE = 15;
const PLATE_HALF = 14;

type Props = { pieces: Piece[]; delay?: number };

/** The trip from left to right: tube for each bus, hanging straps on foot. */
export function Handrail({ pieces, delay = 0 }: Props) {
  const { scheme, colors } = useTheme();
  const { fontScale } = useLayout();
  const [width, setWidth] = useState(0);
  const drawn = useSharedValue(0);
  const items = useMemo(
    () => (width ? layoutRail(pieces, width - 2 * EDGE, fontScale) : null),
    [pieces, width, fontScale],
  );

  useEffect(() => {
    if (!width) return;
    drawn.value = withDelay(
      delay,
      withTiming(1, { duration: 620, easing: Easing.out(Easing.cubic) }),
    );
  }, [delay, drawn, width]);

  const room = Math.max(0, PLATE_HALF * fontScale - HIGH);
  const drawing = useAnimatedStyle(() => ({ width: drawn.value * width }));
  const rides = pieces.flatMap(piece =>
    piece.kind === 'ride' ? [piece.ride] : [],
  );

  return (
    <View
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {width > 0 && !items && (
        <View style={styles.plates}>
          {rides.map((ride, index) => (
            <LinePlate key={index} line={ride.line} />
          ))}
        </View>
      )}
      {items && (
        <Animated.View
          style={[styles.window, { height: HEIGHT + 2 * room }, drawing]}
        >
          <View style={{ width, marginTop: room }}>
            <Svg width={width} height={HEIGHT}>
              <Tube
                items={items}
                outline={scheme === 'dark' ? '#1B071D' : RAIL_OUTLINE}
                strap={colors.structure}
              />
            </Svg>
            {items.map(
              (item, index) =>
                item.kind === 'ride' && (
                  <View
                    key={index}
                    style={[
                      styles.plate,
                      {
                        left: item.x + EDGE,
                        width: item.width,
                        top: item.y - PLATE_HALF * Math.max(1, fontScale),
                      },
                    ]}
                  >
                    <LinePlate line={item.line} />
                  </View>
                ),
            )}
          </View>
        </Animated.View>
      )}
    </View>
  );
}

type TubeProps = { items: RailItem[]; outline: string; strap: string };

function Tube({ items, outline, strap }: TubeProps) {
  const path = tubePath(items.map(item => ({ ...item, x: item.x + EDGE })));
  const rides = items.filter(item => item.kind === 'ride');
  const joints = rides.flatMap(item => [
    { x: item.x + EDGE, y: item.y },
    { x: item.x + item.width + EDGE, y: item.y },
  ]);
  return (
    <>
      {items.map(
        (item, index) =>
          item.kind === 'walk' && (
            <Straps key={index} item={item} color={strap} />
          ),
      )}
      <Path d={path} stroke={outline} strokeWidth={17} fill="none" />
      <Path d={path} stroke={RAIL} strokeWidth={11} fill="none" />
      <Path
        d={path}
        stroke={RAIL_SHINE}
        strokeWidth={2.5}
        fill="none"
        transform="translate(0 -2.5)"
      />
      {joints.map(({ x, y }, index) => (
        <Circle
          key={index}
          cx={x}
          cy={y}
          r={7}
          fill={METAL}
          stroke={outline}
          strokeWidth={3}
        />
      ))}
    </>
  );
}

function Straps({ item, color }: { item: RailItem; color: string }) {
  const count = Math.max(1, Math.floor((item.width - 12) / STRAP_SPACE));
  const space = item.width / count;
  const top = item.y - 7;
  return (
    <>
      <Line
        x1={item.x + EDGE}
        x2={item.x + item.width + EDGE}
        y1={top}
        y2={top}
        stroke={color}
        strokeWidth={2.5}
      />
      {Array.from({ length: count }, (_, index) => {
        const x = item.x + EDGE + space * (index + 0.5);
        return (
          <Path
            key={index}
            d={`M${x} ${top}v7m-4.500 0h9v4a4.500 4.500 0 0 1-9 0z`}
            stroke={color}
            strokeWidth={2.5}
            strokeLinejoin="round"
            fill="none"
          />
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  window: { overflow: 'hidden' },
  plate: { position: 'absolute', alignItems: 'center' },
  plates: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
