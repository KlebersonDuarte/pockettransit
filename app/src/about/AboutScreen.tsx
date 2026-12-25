import type { ReactNode } from 'react';
import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { City, Source } from '../core/transitCore';
import { totalBytes } from '../core/transitCore';
import {
  deleteFavorites,
  favorites,
  hasFavorites,
} from '../favorites/favorites';
import { go } from '../state/navigation';
import { formatDate, formatSize } from '../text/format';
import { type, useTheme } from '../theme/theme';
import { FullScreen } from '../ui/FullScreen';
import { SeatFabric } from '../ui/SeatFabric';
import { StopButton } from '../ui/StopButton';
import { showToast } from '../ui/toast';
import { TextButton } from '../ui/Touch';
import { useText } from '../ui/useText';
import { LIBRARIES } from './libraries';

export function AboutScreen({ city }: { city: City }) {
  const { colors } = useTheme();
  const { language, messages } = useText();
  const insets = useSafeAreaInsets();
  const { manifest } = city;
  const ink = { color: colors.text };
  return (
    <FullScreen title={messages.about}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 28 },
        ]}
      >
        <View style={styles.fabric}>
          <SeatFabric />
        </View>
        <Section title={manifest.name}>
          <Text style={[type.body, ink]}>
            {messages.converted(formatDate(manifest.createdOn, language))}
          </Text>
          <Text style={[type.body, ink]}>
            {messages.validUntil(formatDate(manifest.lastDay, language))}
          </Text>
          <Text style={[type.body, ink]}>
            {messages.spaceUsed(formatSize(totalBytes(manifest), language))}
          </Text>
          <View style={styles.start}>
            <TextButton
              label={messages.changeCity}
              onPress={() => go({ name: 'cities' })}
            />
          </View>
        </Section>
        <Section title={messages.aboutTitle}>
          <SourceLine
            title={messages.timetableSource}
            source={manifest.sources.timetable}
          />
          <SourceLine
            title={messages.mapSource}
            source={manifest.sources.map}
          />
        </Section>
        <Section title={messages.privacyTitle}>
          <Text style={[type.body, ink]}>{messages.privacy}</Text>
          <DeleteFavorites />
        </Section>
        <Section title={messages.licensesTitle}>
          {LIBRARIES.map(({ name, license }) => (
            <View key={name} style={styles.library} accessible>
              <Text style={[type.body, styles.name, ink]}>{name}</Text>
              <Text style={[type.body, { color: colors.quiet }]}>
                {license}
              </Text>
            </View>
          ))}
        </Section>
      </ScrollView>
    </FullScreen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Animated.View
      layout={LinearTransition.duration(200)}
      style={styles.section}
    >
      <Text
        accessibilityRole="header"
        style={[type.title, { color: colors.text }]}
      >
        {title}
      </Text>
      {children}
    </Animated.View>
  );
}

function SourceLine({ title, source }: { title: string; source: Source }) {
  const { colors } = useTheme();
  const { messages } = useText();
  return (
    <View style={styles.source}>
      <Text style={[type.strong, { color: colors.text }]}>{title}</Text>
      <Text style={[type.body, { color: colors.text }]}>
        {messages.sourceLine(source.credit, source.license)}
      </Text>
      <View style={styles.start}>
        <TextButton
          label={messages.openSource}
          onPress={() => Linking.openURL(source.url).catch(() => undefined)}
        />
      </View>
    </View>
  );
}

function DeleteFavorites() {
  const { colors } = useTheme();
  const { messages } = useText();
  favorites.use();
  const [isAsking, setIsAsking] = useState(false);
  if (!hasFavorites()) return null;
  if (!isAsking) {
    return (
      <View style={styles.start}>
        <TextButton
          label={messages.deleteFavorites}
          onPress={() => setIsAsking(true)}
        />
      </View>
    );
  }
  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      style={[styles.asking, { backgroundColor: colors.background }]}
    >
      <Text
        accessibilityRole="alert"
        style={[type.strong, { color: colors.text }]}
      >
        {messages.confirmDelete}
      </Text>
      <StopButton
        label={messages.confirm}
        onPress={() => {
          deleteFavorites();
          showToast(messages.deleted);
        }}
      />
      <TextButton label={messages.cancel} onPress={() => setIsAsking(false)} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 28,
    paddingHorizontal: 20,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  fabric: { height: 72, marginHorizontal: -20, overflow: 'hidden' },
  section: { gap: 10 },
  source: { gap: 6 },
  start: { alignSelf: 'flex-start' },
  library: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  name: { flexGrow: 1, flexShrink: 1 },
  asking: { borderRadius: 16, padding: 16, gap: 12 },
});
