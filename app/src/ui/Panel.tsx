import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/theme';
import { useLayout } from './useLayout';

type Props = { header?: ReactNode; footer?: ReactNode; children: ReactNode };

/** The part of the screen that the thumb reaches. */
export function Panel({ header, footer, children }: Props) {
  const { colors } = useTheme();
  const { isSideBySide } = useLayout();
  const insets = useSafeAreaInsets();
  const sides = {
    paddingLeft: 20 + (isSideBySide ? 0 : insets.left),
    paddingRight: 20 + insets.right,
  };
  return (
    <Animated.View
      entering={FadeInDown.duration(260)}
      style={[
        styles.panel,
        isSideBySide && [styles.fill, { paddingTop: insets.top }],
        { backgroundColor: colors.sheet },
      ]}
    >
      {header && <View style={[styles.header, sides]}>{header}</View>}
      <ScrollView
        style={styles.scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          sides,
          !header && styles.noHeader,
          !footer && { paddingBottom: insets.bottom + 20 },
        ]}
      >
        {children}
      </ScrollView>
      {footer && (
        <View
          style={[styles.footer, sides, { paddingBottom: insets.bottom + 14 }]}
        >
          {footer}
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: { flexShrink: 1 },
  fill: { flex: 1 },
  header: { paddingTop: 12, paddingBottom: 6 },
  noHeader: { paddingTop: 18 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: 12, paddingBottom: 12 },
  footer: { paddingTop: 8 },
});
