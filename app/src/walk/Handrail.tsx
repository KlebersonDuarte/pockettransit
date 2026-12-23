import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { RAIL, RAIL_OUTLINE, useTheme } from '../theme/theme';

const SECONDS_PER_STRAP = 180;
const MOST_STRAPS = 7;

export function strapsFor(seconds: number): number {
  if (seconds === 0) return 0;
  return Math.min(MOST_STRAPS, Math.ceil(seconds / SECONDS_PER_STRAP));
}

type Props = { seconds: number; swing: unknown };

export function Handrail({ seconds, swing }: Props) {
  const straps = Array.from({ length: strapsFor(seconds) }, (_, i) => i);
  return (
    <View
      style={styles.rail}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.straps}>
        {straps.map(index => (
          <Strap key={index} index={index} swing={swing} />
        ))}
      </View>
      <View style={styles.tube}>
        <View style={styles.shine} />
      </View>
      <View style={[styles.joint, styles.start]} />
      <View style={[styles.joint, styles.end]} />
    </View>
  );
}

function Strap({ index, swing }: { index: number; swing: unknown }) {
  const { colors } = useTheme();
  const angle = useSharedValue(0);

  useEffect(() => {
    angle.value = withDelay(
      index * 45,
      withSequence(
        withTiming(16, { duration: 170 }),
        withSpring(0, { mass: 1, damping: 3.2, stiffness: 70 }),
      ),
    );
  }, [angle, index, swing]);

  const swinging = useAnimatedStyle(() => ({
    transform: [{ rotate: `${angle.value}deg` }],
  }));

  return (
    <Animated.View
      testID="strap"
      entering={FadeIn.delay(index * 45)}
      exiting={FadeOut.duration(120)}
      layout={LinearTransition.duration(260)}
    >
      <Animated.View style={[styles.strap, swinging]}>
        <View style={[styles.band, { backgroundColor: colors.structure }]} />
        <View style={[styles.grip, { borderColor: colors.structure }]} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  rail: { height: 74 },
  tube: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 18,
    backgroundColor: RAIL,
    borderColor: RAIL_OUTLINE,
    borderTopWidth: 3,
    borderBottomWidth: 3,
  },
  shine: { height: 3, marginTop: 2, backgroundColor: '#FFC59B' },
  joint: {
    position: 'absolute',
    top: -4,
    width: 14,
    height: 26,
    borderRadius: 4,
    backgroundColor: '#D9CFD8',
    borderColor: RAIL_OUTLINE,
    borderWidth: 3,
  },
  start: { left: 18 },
  end: { right: 18 },
  straps: {
    position: 'absolute',
    top: 12,
    left: 44,
    right: 44,
    flexDirection: 'row',
    justifyContent: 'space-evenly',
  },
  strap: { alignItems: 'center', transformOrigin: 'top' },
  band: { width: 7, height: 26 },
  grip: {
    width: 26,
    height: 24,
    marginTop: -3,
    borderWidth: 5,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 13,
    borderBottomRightRadius: 13,
  },
});
