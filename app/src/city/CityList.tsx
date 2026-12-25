import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
} from 'react-native-reanimated';
import type { InstalledCity } from '../core/transitCore';
import { formatSize } from '../text/format';
import { RAIL, RAIL_OUTLINE, type, useTheme } from '../theme/theme';
import { Row } from '../ui/Row';
import { StopButton } from '../ui/StopButton';
import { showToast } from '../ui/toast';
import { IconButton, TextButton } from '../ui/Touch';
import { useText } from '../ui/useText';
import { CityOffer } from './CityOffer';
import {
  chooseCity,
  knownCities,
  openName,
  readFirstCities,
  removeCity,
} from './cities';
import { cityDownload, cityState } from './cityState';
import { isChangingCity } from './cityUpdate';

export function CityList() {
  const { colors } = useTheme();
  const { language, messages } = useText();
  const { installed, listed, status } = knownCities.use();
  const download = cityDownload.use();
  cityState.use();
  const open = openName();
  const [asking, setAsking] = useState<string | null>(null);
  const missing = listed.filter(
    ({ city }) => !installed.some(({ manifest }) => manifest.city === city),
  );
  const isLate = status !== 'checking' && status !== 'known';

  const choose = (name: string) => {
    setAsking(null);
    if (!chooseCity(name)) showToast(messages.waitDownload);
  };
  const remove = ({ manifest }: InstalledCity) => {
    setAsking(null);
    removeCity(manifest.city).then(failure =>
      showToast(
        failure
          ? messages.failures[failure]
          : messages.cityDeleted(manifest.name),
      ),
    );
  };
  const offerOf = (name: string) =>
    download?.city === name && (
      <Animated.View
        entering={FadeIn.duration(180)}
        exiting={FadeOut.duration(120)}
        style={styles.offer}
      >
        <CityOffer isSmall download={download} />
      </Animated.View>
    );

  return (
    <View style={styles.list}>
      {installed.map(city => {
        const { city: name, name: title } = city.manifest;
        const size = formatSize(city.usedBytes, language);
        const isOpen = name === open;
        return (
          <Animated.View
            key={name}
            layout={LinearTransition.duration(220)}
            exiting={FadeOut.duration(140)}
            style={[styles.city, { backgroundColor: colors.background }]}
          >
            {isOpen && <View style={styles.rail} />}
            <Row
              icon="bus"
              title={title}
              detail={isOpen ? messages.isOpen(size) : messages.onPhone(size)}
              onPress={() => choose(name)}
              end={
                <IconButton
                  icon="trash"
                  label={messages.deleteCity(title)}
                  onPress={() => {
                    if (isChangingCity()) showToast(messages.waitDownload);
                    else setAsking(asking === name ? null : name);
                  }}
                />
              }
            />
            {asking === name ? (
              <Animated.View
                entering={FadeIn.duration(180)}
                style={styles.offer}
              >
                <Text
                  accessibilityRole="alert"
                  style={[type.strong, { color: colors.text }]}
                >
                  {messages.confirmDeleteCity(title, size)}
                </Text>
                <StopButton
                  label={messages.confirm}
                  onPress={() => remove(city)}
                />
                <TextButton
                  label={messages.cancel}
                  onPress={() => setAsking(null)}
                />
              </Animated.View>
            ) : (
              offerOf(name)
            )}
          </Animated.View>
        );
      })}
      {missing.map(({ city, name }) => (
        <Animated.View
          key={city}
          entering={FadeInDown.duration(240)}
          layout={LinearTransition.duration(220)}
          style={[
            styles.city,
            styles.missing,
            { borderColor: colors.line, backgroundColor: colors.sheet },
          ]}
        >
          <Row
            icon="download"
            title={name}
            detail={messages.notOnPhone}
            onPress={() => choose(city)}
          />
          {offerOf(city)}
        </Animated.View>
      ))}
      {status === 'checking' && !missing.length && (
        <Text style={[type.body, { color: colors.quiet }]}>
          {messages.checking}
        </Text>
      )}
      {isLate && (
        <View style={styles.late}>
          <Text
            accessibilityRole="alert"
            style={[type.body, { color: colors.text }]}
          >
            {status === 'offline' && installed.length
              ? messages.listOffline
              : messages.failures[status]}
          </Text>
          <TextButton label={messages.tryAgain} onPress={readFirstCities} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  city: {
    borderRadius: 16,
    paddingLeft: 18,
    paddingRight: 8,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  missing: { borderWidth: 1.5, borderStyle: 'dashed' },
  rail: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 9,
    borderRightWidth: 2.5,
    borderRightColor: RAIL_OUTLINE,
    backgroundColor: RAIL,
  },
  offer: { gap: 12, paddingTop: 4, paddingBottom: 12, paddingRight: 10 },
  late: { gap: 12, alignItems: 'flex-start' },
});
