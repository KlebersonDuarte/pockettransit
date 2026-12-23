import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Linking,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { messagesFor, phoneLanguage } from '../text/messages';
import { type, useTheme } from '../theme/theme';
import { PRACA_DA_LIBERDADE, PRACA_SETE } from './places';
import { StopButton } from './StopButton';
import { useBundledMap } from './useBundledMap';
import { useWalk } from './useWalk';
import { WalkMap } from './WalkMap';
import { WalkPanel } from './WalkPanel';

const COPYRIGHT = 'https://www.openstreetmap.org/copyright';

export function WalkScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const sideBySide = width > height && width >= 560;
  const [language] = useState(phoneLanguage);
  const messages = messagesFor(language);
  const map = useBundledMap();
  const { destination, walk, choose } = useWalk(PRACA_DA_LIBERDADE, PRACA_SETE);
  const [fitRequest, setFitRequest] = useState(0);
  const showWalk = useCallback(() => setFitRequest(value => value + 1), []);
  const previousLayout = useRef(sideBySide);

  useEffect(() => {
    if (previousLayout.current === sideBySide) return;
    previousLayout.current = sideBySide;
    const afterLayout = setTimeout(showWalk, 250);
    return () => clearTimeout(afterLayout);
  }, [sideBySide, showWalk]);

  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: colors.background },
        sideBySide && styles.row,
      ]}
    >
      <View style={styles.map}>
        {map.state.status === 'ready' && (
          <Animated.View entering={FadeIn.duration(300)} style={styles.fill}>
            <WalkMap
              mapPath={map.state.path}
              language={language}
              label={messages.mapLabel}
              origin={PRACA_DA_LIBERDADE}
              destination={destination}
              fitRequest={fitRequest}
              onChoose={choose}
              onFail={map.fail}
            />
            <Pressable
              accessibilityRole="link"
              hitSlop={16}
              onPress={() => Linking.openURL(COPYRIGHT).catch(() => undefined)}
              style={[
                styles.credit,
                { backgroundColor: colors.sheet, left: insets.left + 8 },
              ]}
            >
              <Text style={[type.credit, { color: colors.text }]}>
                © OpenStreetMap
              </Text>
            </Pressable>
          </Animated.View>
        )}
        <View
          pointerEvents="none"
          style={[
            styles.statusBar,
            { height: insets.top, backgroundColor: colors.background },
          ]}
        />
        {map.state.status === 'preparing' && (
          <View style={styles.notice}>
            <Text style={[type.title, styles.center, { color: colors.text }]}>
              {messages.preparing}
            </Text>
          </View>
        )}
        {map.state.status === 'failed' && (
          <View style={styles.notice}>
            <Text
              accessibilityRole="alert"
              style={[type.body, styles.center, { color: colors.text }]}
            >
              {messages.failures[map.state.failure]}
            </Text>
            <StopButton label={messages.tryAgain} onPress={map.retry} />
          </View>
        )}
      </View>
      <View
        style={
          sideBySide ? [styles.side, { paddingTop: insets.top }] : styles.bottom
        }
      >
        <WalkPanel
          walk={walk}
          language={language}
          messages={messages}
          mapReady={map.state.status === 'ready'}
          insets={sideBySide ? { ...insets, left: 0 } : insets}
          onShowWalk={showWalk}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  row: { flexDirection: 'row' },
  fill: { flex: 1 },
  map: { flex: 1 },
  bottom: { maxHeight: '62%' },
  side: { width: '44%', justifyContent: 'flex-end' },
  credit: {
    position: 'absolute',
    bottom: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBar: { position: 'absolute', top: 0, left: 0, right: 0, opacity: 0.86 },
  notice: { flex: 1, justifyContent: 'center', padding: 28, gap: 18 },
  center: { textAlign: 'center' },
});
