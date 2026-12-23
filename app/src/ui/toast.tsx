import { useEffect } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createStore } from '../state/store';
import { type, useTheme } from '../theme/theme';

const VISIBLE_MILLIS = 4000;

const toast = createStore<{ text: string } | null>(null);

export function showToast(text: string) {
  toast.set({ text });
}

export function Toast() {
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const shown = toast.use();

  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => toast.set(null), VISIBLE_MILLIS);
    return () => clearTimeout(timer);
  }, [shown]);

  if (!shown) return null;
  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      exiting={FadeOutDown.duration(180)}
      pointerEvents="none"
      style={[
        styles.toast,
        { bottom: bottom + 20, backgroundColor: colors.text },
      ]}
    >
      <Text
        accessibilityLiveRegion="polite"
        style={[type.strong, { color: colors.sheet }]}
      >
        {shown.text}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
});
