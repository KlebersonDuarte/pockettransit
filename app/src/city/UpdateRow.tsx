import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeInDown,
  FadeOut,
  LinearTransition,
} from 'react-native-reanimated';
import { cancelDownload, missingBytes } from '../core/transitCore';
import { formatSize } from '../text/format';
import { RAIL, type, useTheme } from '../theme/theme';
import { FillingRail } from '../ui/FillingRail';
import { Row } from '../ui/Row';
import { showToast } from '../ui/toast';
import { TextButton } from '../ui/Touch';
import { useText } from '../ui/useText';
import { cityUpdate, startUpdate } from './cityUpdate';

export function UpdateRow() {
  const { colors } = useTheme();
  const { language, messages } = useText();
  const update = cityUpdate.use();
  if (update.status === 'none') return null;

  const begin = () => {
    startUpdate().then(hasChanged => {
      if (hasChanged) showToast(messages.updated);
    });
  };
  const detail = () => {
    if (update.status !== 'offered') return null;
    const missing = missingBytes(update.offer);
    if (missing === 0) return messages.updateReady;
    const size = formatSize(missing, language);
    return update.offer.isMetered
      ? messages.downloadMobile(size)
      : messages.download(size);
  };
  return (
    <Animated.View
      entering={FadeInDown.duration(240)}
      exiting={FadeOut.duration(160)}
      layout={LinearTransition.duration(220)}
      style={[styles.box, { backgroundColor: colors.background }]}
    >
      {update.status === 'downloading' && (
        <>
          <FillingRail isSmall percent={update.percent} />
          <TextButton label={messages.pause} onPress={cancelDownload} />
        </>
      )}
      {update.status === 'offered' && (
        <>
          <Row
            icon="download"
            title={
              update.hasEnded ? messages.timetableEnded : messages.newTimetable
            }
            detail={detail()}
            onPress={begin}
          />
          {update.failure && (
            <Text
              accessibilityRole="alert"
              style={[type.small, styles.reason, { color: colors.text }]}
            >
              {messages.failures[update.failure]}
            </Text>
          )}
        </>
      )}
      {update.status === 'tooNew' && (
        <View accessible style={styles.note}>
          <Text style={[type.strong, { color: colors.text }]}>
            {messages.newTimetable}
          </Text>
          <Text style={[type.small, { color: colors.quiet }]}>
            {messages.failures.newer_version}
          </Text>
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 6 },
  note: { paddingVertical: 8, gap: 2 },
  reason: {
    borderLeftWidth: 4,
    borderLeftColor: RAIL,
    paddingLeft: 10,
    marginBottom: 8,
  },
});
