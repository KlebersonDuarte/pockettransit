import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  METAL,
  RAIL,
  RAIL_OUTLINE,
  RAIL_SHINE,
  useTheme,
} from '../theme/theme';
import { useLayout } from './useLayout';

const LARGE_TEXT = 1.5;

type Props = {
  header?: ReactNode;
  hasRail?: boolean;
  /** Something in the header cannot wait for the person to look up. */
  isCalling?: boolean;
  /** The main action, always in sight. */
  footer?: ReactNode;
  children?: ReactNode;
};

/** The part of the screen that the thumb reaches. */
export function Panel(props: Props) {
  const {
    header,
    hasRail = false,
    isCalling = false,
    footer,
    children,
  } = props;
  const { colors } = useTheme();
  const { isSideBySide, fontScale } = useLayout();
  // A tall header would push the main action out of the screen.
  const isHeaderInside = fontScale >= LARGE_TEXT;
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (isCalling) scroll.current?.scrollTo({ y: 0 });
  }, [isCalling]);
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
      {hasRail && !isSideBySide && (
        <View style={styles.rail}>
          <View style={styles.shine} />
          <View style={[styles.joint, styles.jointStart]} />
          <View style={[styles.joint, styles.jointEnd]} />
        </View>
      )}
      {header && !isHeaderInside && (
        <View style={[styles.header, sides]}>{header}</View>
      )}
      <ScrollView
        ref={scroll}
        style={styles.scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          sides,
          !header && styles.noHeader,
          footer ? styles.aboveFooter : { paddingBottom: insets.bottom + 20 },
        ]}
      >
        {header && isHeaderInside && (
          <View style={styles.header}>{header}</View>
        )}
        {children}
      </ScrollView>
      {footer && (
        <View
          style={[
            styles.footer,
            sides,
            { paddingBottom: insets.bottom + 14, borderColor: colors.line },
          ]}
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
  content: { gap: 12 },
  aboveFooter: { paddingBottom: 12 },
  footer: { paddingTop: 12, borderTopWidth: 1.5 },
  rail: {
    height: 16,
    marginTop: -8,
    backgroundColor: RAIL,
    borderColor: RAIL_OUTLINE,
    borderTopWidth: 3,
    borderBottomWidth: 3,
  },
  shine: { height: 2.5, marginTop: 2, backgroundColor: RAIL_SHINE },
  joint: {
    position: 'absolute',
    top: -7,
    width: 14,
    height: 24,
    borderRadius: 4,
    borderWidth: 3,
    borderColor: RAIL_OUTLINE,
    backgroundColor: METAL,
  },
  jointStart: { left: 22 },
  jointEnd: { right: 22 },
});
