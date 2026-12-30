import { StyleSheet, Text } from 'react-native';
import type { Failure } from '../core/transitCore';
import { missingBytes } from '../core/transitCore';
import { formatSize } from '../text/format';
import { RAIL, type, useTheme } from '../theme/theme';
import { FillingRail } from '../ui/FillingRail';
import { StopButton } from '../ui/StopButton';
import { showToast } from '../ui/toast';
import { TextButton } from '../ui/Touch';
import { useText } from '../ui/useText';
import { chooseCity, startDownload } from './cities';
import type { CityDownload } from './cityState';
import { pauseDownload } from './cityUpdate';

type Props = { download: CityDownload; isSmall?: boolean };

/** What the person can do now with a city that is not open. */
export function CityOffer({ download, isSmall }: Props) {
  const { colors } = useTheme();
  const { language, messages } = useText();
  const { step } = download;

  if (step === 'checking' || step === 'opening') {
    return (
      <Text
        accessibilityLiveRegion="polite"
        style={[isSmall ? type.body : type.title, { color: colors.text }]}
      >
        {step === 'checking' ? messages.checking : messages.opening}
      </Text>
    );
  }
  if (step === 'failed') {
    return (
      <>
        <Reason failure={download.failure} />
        <TextButton
          label={messages.tryAgain}
          onPress={() => {
            chooseCity(download.city);
          }}
        />
      </>
    );
  }
  if (step === 'downloading') {
    return (
      <>
        <FillingRail isSmall={isSmall} percent={download.percent} />
        <TextButton label={messages.pause} onPress={pauseDownload} />
      </>
    );
  }
  const { offer, failure } = download;
  const { receivedBytes, isMetered, manifest } = offer;
  const size = formatSize(missingBytes(offer), language);
  const action = isMetered
    ? messages.downloadMobile
    : receivedBytes
    ? messages.resume
    : messages.download;
  return (
    <>
      {failure && <Reason failure={failure} />}
      {isMetered && (
        <Text style={[type.body, { color: colors.text }]}>
          {messages.mobileWarning}
        </Text>
      )}
      <StopButton
        label={action(size)}
        onPress={() => {
          startDownload().then(isClosed => {
            if (isClosed) showToast(messages.cityReady(manifest.name));
          });
        }}
      />
    </>
  );
}

export function Reason({ failure }: { failure: Failure }) {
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

const styles = StyleSheet.create({
  reason: { borderLeftWidth: 5, borderLeftColor: RAIL, paddingLeft: 12 },
});
