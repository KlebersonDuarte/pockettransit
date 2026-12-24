import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  METAL,
  RAIL,
  RAIL_OUTLINE,
  RAIL_SHINE,
  useTheme,
} from '../theme/theme';
import { LinePlate } from '../trip/LinePlate';
import type { CourseRide } from './course';
import { placesOnRail } from './course';

type Props = { ride: CourseRide; ridden: number; nextStop: number };

/** The handrail of the ride, with one mark for each stop and the bus moving along it. */
export function RideRail({ ride, ridden, nextStop }: Props) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const [plate, setPlate] = useState(0);
  const places = useMemo(() => placesOnRail(ride.stops), [ride]);
  const leftOf = (index: number) => {
    if (index === 0) return 0;
    return index === places.length - 1
      ? width - JOINT
      : places[index] * width - MARK / 2;
  };
  const moved = useSharedValue(ridden);
  useEffect(() => {
    moved.value = withTiming(ridden, {
      duration: 1800,
      easing: Easing.linear,
    });
  }, [ridden, moved]);
  const bus = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: Math.min(
          Math.max(moved.value * width - plate / 2, 0),
          Math.max(width - plate, 0),
        ),
      },
    ],
  }));
  const travelled = useAnimatedStyle(() => ({ width: moved.value * width }));

  return (
    <View
      style={styles.space}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.tube, { backgroundColor: colors.line }]}>
        <Animated.View style={[styles.travelled, travelled]}>
          <View style={styles.shine} />
        </Animated.View>
      </View>
      {places.map((_, index) => (
        <View
          key={index}
          style={[
            index === 0 || index === places.length - 1
              ? styles.joint
              : styles.mark,
            index < nextStop && styles.passed,
            { left: leftOf(index) },
          ]}
        />
      ))}
      <Animated.View
        style={[styles.bus, bus]}
        onLayout={event => setPlate(event.nativeEvent.layout.width)}
      >
        <LinePlate line={{ number: ride.line, name: '', color: ride.color }} />
        <View style={styles.tip} />
      </Animated.View>
    </View>
  );
}

const JOINT = 14;
const MARK = 9;
const TUBE = 18;

const styles = StyleSheet.create({
  space: { paddingTop: 44, height: 44 + 28 },
  tube: {
    height: TUBE,
    marginTop: 5,
    borderWidth: 3,
    borderColor: RAIL_OUTLINE,
    overflow: 'hidden',
  },
  travelled: { flex: 1, backgroundColor: RAIL },
  shine: { height: 2.5, marginTop: 2, backgroundColor: RAIL_SHINE },
  mark: {
    position: 'absolute',
    top: 44 + 5 + (TUBE - MARK) / 2,
    width: MARK,
    height: MARK,
    borderRadius: MARK / 2,
    borderWidth: 2,
    borderColor: RAIL_OUTLINE,
    backgroundColor: '#FFFFFF',
  },
  joint: {
    position: 'absolute',
    top: 44,
    width: JOINT,
    height: 28,
    borderRadius: 4,
    borderWidth: 3,
    borderColor: RAIL_OUTLINE,
    backgroundColor: METAL,
  },
  passed: { backgroundColor: RAIL_SHINE },
  bus: { position: 'absolute', top: 0, left: 0, alignItems: 'center' },
  tip: {
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderTopWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: RAIL_OUTLINE,
  },
});
