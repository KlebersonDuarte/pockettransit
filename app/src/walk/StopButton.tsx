import { Pressable, StyleSheet, Text } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { type, useTheme } from '../theme/theme';

const DEPTH = 6;

type Props = { label: string; onPress: () => void };

export function StopButton({ label, onPress }: Props) {
  const { colors } = useTheme();
  const sunk = useSharedValue(0);
  const face = useAnimatedStyle(() => ({
    transform: [{ translateY: sunk.value * (DEPTH - 1) }],
  }));

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      onPressIn={() => {
        sunk.value = withTiming(1, { duration: 70 });
      }}
      onPressOut={() => {
        sunk.value = withSpring(0, { damping: 11, stiffness: 320 });
      }}
      style={[styles.edge, { backgroundColor: colors.stopEdge }]}
    >
      <Animated.View
        style={[styles.face, { backgroundColor: colors.stop }, face]}
      >
        <Text style={[type.button, styles.label, { color: colors.onStop }]}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  edge: { borderRadius: 18, paddingBottom: DEPTH },
  face: {
    minHeight: 56,
    borderRadius: 18,
    paddingHorizontal: 20,
    paddingVertical: 12,
    justifyContent: 'center',
  },
  label: { textAlign: 'center' },
});
