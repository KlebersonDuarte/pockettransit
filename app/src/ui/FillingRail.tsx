import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  METAL,
  RAIL,
  RAIL_OUTLINE,
  RAIL_SHINE,
  type,
  useTheme,
} from '../theme/theme';
import { useText } from './useText';

type Props = { percent: number; isSmall?: boolean };

/** Progress of a download, drawn as a handrail that grows. */
export function FillingRail({ percent, isSmall = false }: Props) {
  const { colors } = useTheme();
  const { messages } = useText();
  const filled = useSharedValue(percent);
  useEffect(() => {
    filled.value = withTiming(percent, { duration: 260 });
  }, [filled, percent]);
  const filling = useAnimatedStyle(() => ({
    width: `${Math.max(3, filled.value)}%`,
  }));
  return (
    <View
      style={styles.group}
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      accessibilityLabel={messages.downloading(percent)}
    >
      <Text
        style={[isSmall ? type.strong : type.figure, { color: colors.text }]}
      >
        {messages.downloading(percent)}
      </Text>
      <View style={[styles.wire, { backgroundColor: colors.line }]}>
        <Animated.View style={[styles.tube, filling]}>
          <View style={styles.shine} />
          <View style={styles.joint} />
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 10 },
  wire: { height: 20, borderRadius: 10, marginVertical: 6 },
  tube: {
    height: 20,
    borderRadius: 10,
    borderWidth: 3,
    borderColor: RAIL_OUTLINE,
    backgroundColor: RAIL,
  },
  shine: {
    height: 3,
    marginTop: 2,
    marginHorizontal: 8,
    borderRadius: 2,
    backgroundColor: RAIL_SHINE,
  },
  joint: {
    position: 'absolute',
    right: -4,
    top: -7,
    width: 14,
    height: 28,
    borderRadius: 4,
    borderWidth: 3,
    borderColor: RAIL_OUTLINE,
    backgroundColor: METAL,
  },
});
