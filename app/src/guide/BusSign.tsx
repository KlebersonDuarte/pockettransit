import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInRight,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { METAL, colorsFor, type } from '../theme/theme';
import { NameText } from '../ui/NameText';

const { stop, onStop, background } = colorsFor('light');
const GLASS = colorsFor('dark').background;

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
  const ink = { color: isLit ? onStop : background };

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
        <NameText style={[type.sign, ink]}>{title}</NameText>
        {detail && <NameText style={[type.strong, ink]}>{detail}</NameText>}
      </Animated.View>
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
  lit: { backgroundColor: stop },
  words: { paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
});
