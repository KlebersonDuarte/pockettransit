import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInRight,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';
import { METAL, type } from '../theme/theme';

const GLASS = '#160A18';
const AMBER = '#FFB43C';
const LIT = '#C8102E';
const DOT = 3;

type Props = { title: string; detail?: string; isLit?: boolean };

/** The sign inside a bus. It lights up in red when it is time to get off. */
export function BusSign({ title, detail, isLit = false }: Props) {
  const light = useSharedValue(isLit ? 1 : 0);
  useEffect(() => {
    light.value = isLit
      ? withSequence(
          withRepeat(
            withSequence(
              withTiming(1, { duration: 160 }),
              withTiming(0.25, { duration: 240 }),
            ),
            4,
          ),
          withTiming(1, { duration: 160 }),
        )
      : withTiming(0, { duration: 300 });
  }, [isLit, light]);
  const glass = useAnimatedStyle(() => ({ opacity: light.value }));
  const ink = { color: isLit ? '#FFFFFF' : AMBER };

  return (
    <View
      accessible
      accessibilityLiveRegion={isLit ? 'assertive' : 'polite'}
      accessibilityLabel={detail ? `${title}. ${detail}` : title}
      style={styles.frame}
    >
      <Animated.View
        testID={isLit ? 'lit-sign' : 'sign'}
        style={[StyleSheet.absoluteFill, styles.lit, glass]}
      />
      <Animated.View
        key={title}
        entering={isLit ? FadeIn.duration(120) : FadeInRight.duration(320)}
        style={styles.words}
      >
        <Text style={[type.sign, ink]}>{title}</Text>
        {detail && <Text style={[type.strong, ink]}>{detail}</Text>}
      </Animated.View>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%">
          <Defs>
            <Pattern
              id="dots"
              width={DOT}
              height={DOT}
              patternUnits="userSpaceOnUse"
            >
              <Path d={`M0 0H${DOT}M0 0V${DOT}`} stroke={GLASS} />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#dots)" opacity={0.32} />
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    minHeight: 92,
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 4,
    borderColor: METAL,
    backgroundColor: GLASS,
    overflow: 'hidden',
  },
  lit: { backgroundColor: LIT },
  words: { paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
});
