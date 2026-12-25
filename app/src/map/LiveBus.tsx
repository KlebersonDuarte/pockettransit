import { Marker } from '@maplibre/maplibre-react-native';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { useReducedMotion, ZoomIn } from 'react-native-reanimated';
import type { Point } from '../core/answers';
import { type, useTheme } from '../theme/theme';
import { Icon } from '../ui/Icon';
import type { LiveMark } from './scene';

const SLIDE_MILLIS = 900;

/** Slides to a new reading, and never moves without one. */
function useSlide({ lat, lon }: Point): Point {
  const reducedMotion = useReducedMotion();
  const [shown, setShown] = useState<Point>({ lat, lon });
  const latest = useRef(shown);
  useEffect(() => {
    const start = latest.current;
    const show = (point: Point) => {
      latest.current = point;
      setShown(point);
    };
    if (start.lat === lat && start.lon === lon) return;
    if (reducedMotion) return show({ lat, lon });
    const began = performance.now();
    let frame = requestAnimationFrame(function step() {
      const part = Math.min(1, (performance.now() - began) / SLIDE_MILLIS);
      const eased = 1 - (1 - part) ** 3;
      show({
        lat: start.lat + (lat - start.lat) * eased,
        lon: start.lon + (lon - start.lon) * eased,
      });
      if (part < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [lat, lon, reducedMotion]);
  return shown;
}

export function LiveBus({ mark }: { mark: LiveMark }) {
  const { colors } = useTheme();
  const { lat, lon } = useSlide(mark);
  return (
    <Marker id={`live-${mark.vehicle}`} lngLat={[lon, lat]}>
      <Animated.View
        testID="live-bus"
        entering={ZoomIn.springify().damping(14)}
        style={[
          styles.bus,
          { backgroundColor: colors.live, borderColor: colors.sheet },
        ]}
      >
        <Icon name="bus" color={colors.onLive} size={16} />
        <Text
          maxFontSizeMultiplier={1.3}
          style={[type.plate, { color: colors.onLive }]}
        >
          {mark.line}
        </Text>
      </Animated.View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  bus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 11,
    borderWidth: 2.5,
  },
});
