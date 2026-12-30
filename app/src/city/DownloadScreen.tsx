import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DeleteFavorites } from '../favorites/DeleteFavorites';
import { type, useTheme } from '../theme/theme';
import { SeatFabric } from '../ui/SeatFabric';
import { TextButton } from '../ui/Touch';
import { useLayout } from '../ui/useLayout';
import { useText } from '../ui/useText';
import { CityList } from './CityList';
import { CityOffer, Reason } from './CityOffer';
import { forgetChoice, knownCities } from './cities';
import type { CityState } from './cityState';
import { cityDownload } from './cityState';

const QUIET_MILLIS = 400;

type Props = { state: Exclude<CityState, { status: 'ready' }> };

/** Before a city opens. */
export function DownloadScreen({ state }: Props) {
  const { colors } = useTheme();
  const { messages } = useText();
  const { isSideBySide } = useLayout();
  const insets = useSafeAreaInsets();
  const { installed, listed, status } = knownCities.use();
  const download = cityDownload.use();
  const known = new Set([
    ...installed.map(({ manifest }) => manifest.city),
    ...listed.map(({ city }) => city),
  ]);
  const ink = { color: colors.text };

  const content = () => {
    if (state.status === 'away' && state.failure) {
      return <Reason failure={state.failure} />;
    }
    if (state.status === 'opening' || download?.step === 'opening') {
      return <Late>{messages.opening}</Late>;
    }
    if (!download) {
      return status === 'checking' && !known.size ? (
        <Late>{messages.checking}</Late>
      ) : (
        <>
          {known.size > 0 && (
            <Text accessibilityRole="header" style={[type.city, ink]}>
              {messages.whichCity}
            </Text>
          )}
          <CityList />
          <DeleteFavorites />
        </>
      );
    }
    if (download.step === 'checking') return <Late>{messages.checking}</Late>;
    return (
      <>
        {'offer' in download && (
          <Animated.View
            entering={FadeInDown.duration(320)}
            style={styles.group}
          >
            <Text accessibilityRole="header" style={[type.city, ink]}>
              {download.offer.manifest.name}
            </Text>
            <Text style={[type.body, ink]}>{messages.downloadText}</Text>
          </Animated.View>
        )}
        <CityOffer download={download} />
        {known.size > 1 && download.step !== 'downloading' && (
          <TextButton label={messages.otherCity} onPress={forgetChoice} />
        )}
        {'offer' in download && (
          <Text style={[type.small, { color: colors.quiet }]}>
            {messages.downloadPrivacy}
          </Text>
        )}
        {download.step !== 'downloading' && <DeleteFavorites />}
      </>
    );
  };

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
        {content()}
      </ScrollView>
    </View>
  );
}

/** Appears only when the wait is long enough to need an explanation. */
function Late({ children }: { children: ReactNode }) {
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
      {children}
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
});
