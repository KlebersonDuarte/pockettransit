import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Failure } from '../core/transitCore';
import { cancelDownload, missingBytes } from '../core/transitCore';
import { formatSize } from '../text/format';
import { RAIL, type, useTheme } from '../theme/theme';
import { FillingRail } from '../ui/FillingRail';
import { SeatFabric } from '../ui/SeatFabric';
import { StopButton } from '../ui/StopButton';
import { TextButton } from '../ui/Touch';
import { useLayout } from '../ui/useLayout';
import { useText } from '../ui/useText';
import type { CityState } from './cityState';
import { checkCity, startDownload } from './cityState';

const QUIET_MILLIS = 400;

type Props = { state: Exclude<CityState, { status: 'ready' }> };

export function DownloadScreen({ state }: Props) {
  const { colors } = useTheme();
  const { messages } = useText();
  const { isSideBySide } = useLayout();
  const insets = useSafeAreaInsets();
  const offer = 'offer' in state ? state.offer : null;
  const ink = { color: colors.text };

  return (
    <View
      style={[
        styles.screen,
        isSideBySide && styles.row,
        { backgroundColor: colors.sheet },
      ]}
    >
      <View style={styles.fabric}>
        <SeatFabric />
      </View>
      <ScrollView
        style={isSideBySide ? styles.side : styles.bottom}
        contentContainerStyle={[
          styles.content,
          isSideBySide && { paddingTop: insets.top + 24 },
          {
            paddingBottom: insets.bottom + 24,
            paddingRight: insets.right + 24,
          },
        ]}
      >
        {state.status === 'opening' && <Waiting text={messages.opening} />}
        {state.status === 'checking' && <Waiting text={messages.checking} />}
        {state.status === 'unavailable' && (
          <>
            <Reason failure={state.failure} />
            {state.failure !== 'core_unavailable' && (
              <StopButton
                label={messages.tryAgain}
                onPress={() => checkCity(null)}
              />
            )}
          </>
        )}
        {offer && (
          <Animated.View
            entering={FadeInDown.duration(320)}
            style={styles.group}
          >
            <Text accessibilityRole="header" style={[type.city, ink]}>
              {offer.manifest.name}
            </Text>
            <Text style={[type.body, ink]}>{messages.downloadText}</Text>
          </Animated.View>
        )}
        {state.status === 'offered' && <Offer state={state} />}
        {state.status === 'downloading' && (
          <>
            <FillingRail percent={state.percent} />
            <TextButton label={messages.pause} onPress={cancelDownload} />
          </>
        )}
        {offer && (
          <Text style={[type.small, { color: colors.quiet }]}>
            {messages.downloadPrivacy}
          </Text>
        )}
      </ScrollView>
    </View>
  );
}

function Offer({
  state,
}: {
  state: Extract<CityState, { status: 'offered' }>;
}) {
  const { colors } = useTheme();
  const { language, messages } = useText();
  const { receivedBytes, isMetered } = state.offer;
  const size = formatSize(missingBytes(state.offer), language);
  const action = isMetered
    ? messages.downloadMobile
    : receivedBytes
    ? messages.resume
    : messages.download;
  return (
    <>
      {state.failure && <Reason failure={state.failure} />}
      {isMetered && (
        <Text style={[type.body, { color: colors.text }]}>
          {messages.mobileWarning}
        </Text>
      )}
      <StopButton
        label={action(size)}
        onPress={() => {
          startDownload();
        }}
      />
    </>
  );
}

function Reason({ failure }: { failure: Failure }) {
  const { colors } = useTheme();
  const { messages } = useText();
  return (
    <Text
      accessibilityRole="alert"
      style={[type.body, styles.reason, { color: colors.text }]}
    >
      {messages.failures[failure]}
    </Text>
  );
}

/** Appears only when the wait is long enough to need an explanation. */
function Waiting({ text }: { text: string }) {
  const { colors } = useTheme();
  const [isLong, setIsLong] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsLong(true), QUIET_MILLIS);
    return () => clearTimeout(timer);
  }, []);
  if (!isLong) return null;
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={[type.title, { color: colors.text }]}
    >
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  row: { flexDirection: 'row' },
  fabric: { flex: 1, overflow: 'hidden' },
  bottom: { flexGrow: 0, maxHeight: '78%' },
  side: { flex: 1.2 },
  content: {
    gap: 18,
    paddingLeft: 24,
    paddingTop: 24,
    flexGrow: 1,
    justifyContent: 'center',
  },
  group: { gap: 10 },
  reason: { borderLeftWidth: 5, borderLeftColor: RAIL, paddingLeft: 12 },
});
