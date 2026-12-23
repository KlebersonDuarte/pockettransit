import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOut, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../state/navigation';
import { type, useTheme } from '../theme/theme';
import { IconButton } from './Touch';
import { useText } from './useText';

type Props = { title: string; children: ReactNode };

export function FullScreen({ title, children }: Props) {
  const { colors } = useTheme();
  const { messages } = useText();
  const insets = useSafeAreaInsets();
  return (
    <Animated.View
      entering={SlideInDown.duration(260)}
      exiting={FadeOut.duration(140)}
      accessibilityViewIsModal
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: colors.sheet,
          paddingTop: insets.top + 4,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <View style={styles.bar}>
        <IconButton icon="back" label={messages.back} onPress={goBack} />
        <Text
          accessibilityRole="header"
          style={[type.title, styles.title, { color: colors.text }]}
        >
          {title}
        </Text>
      </View>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingBottom: 6,
  },
  title: { flex: 1 },
});
