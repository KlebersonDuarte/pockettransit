import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, SlideInDown } from 'react-native-reanimated';
import type { Language, Messages } from '../text/messages';
import { formatDistance, formatMinutes } from '../text/messages';
import { type, useTheme } from '../theme/theme';
import { Handrail } from './Handrail';
import { StopButton } from './StopButton';
import type { WalkState } from './useWalk';
import { isSamePlace } from './useWalk';

type Props = {
  walk: WalkState;
  language: Language;
  messages: Messages;
  mapReady: boolean;
  insets: { bottom: number; left: number; right: number };
  onShowWalk: () => void;
};

export function WalkPanel(props: Props) {
  const { walk, language, messages, mapReady, insets, onShowWalk } = props;
  const { colors } = useTheme();
  const ink = { color: colors.text };
  const seconds =
    walk.estimate && !isSamePlace(walk.estimate) ? walk.estimate.seconds : 0;

  return (
    <Animated.View
      entering={SlideInDown.duration(420)}
      style={[styles.panel, { backgroundColor: colors.sheet }]}
    >
      <Handrail seconds={seconds} swing={walk.destination} />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            paddingBottom: insets.bottom + 16,
            paddingLeft: insets.left + 20,
            paddingRight: insets.right + 20,
          },
        ]}
      >
        <Text style={[type.title, ink]} accessibilityRole="header">
          {messages.title}
        </Text>
        <WalkAnswer walk={walk} language={language} messages={messages} />
        {mapReady && (
          <>
            <Text style={[type.body, ink]}>{messages.hint}</Text>
            <View style={styles.button}>
              <StopButton label={messages.showWalk} onPress={onShowWalk} />
            </View>
            <Text style={[type.body, { color: colors.structure }]}>
              {messages.offline}
            </Text>
          </>
        )}
      </ScrollView>
    </Animated.View>
  );
}

type AnswerProps = Pick<Props, 'walk' | 'language' | 'messages'>;

function WalkAnswer({ walk, language, messages }: AnswerProps) {
  const { colors } = useTheme();
  const ink = { color: colors.text };

  if (walk.failure) {
    return (
      <Text style={[type.body, ink]} accessibilityRole="alert">
        {messages.failures[walk.failure]}
      </Text>
    );
  }
  if (!walk.estimate) return <View style={styles.answerSpace} />;
  if (isSamePlace(walk.estimate)) {
    return (
      <Text style={[type.body, ink]} accessibilityLiveRegion="polite">
        {messages.samePlace}
      </Text>
    );
  }

  const minutes = formatMinutes(walk.estimate.seconds);
  const distance = formatDistance(walk.estimate.meters, language);
  return (
    <>
      <Animated.View
        key={`${minutes}-${distance}`}
        entering={FadeInDown.duration(220)}
        style={styles.answer}
        accessible
        accessibilityLiveRegion="polite"
        accessibilityLabel={messages.walk(distance, minutes)}
      >
        <Text
          style={[type.figure, ink]}
        >{`${minutes} ${messages.minutes}`}</Text>
        <Text style={[type.distance, { color: colors.structure }]}>
          {distance}
        </Text>
      </Animated.View>
      <Text style={[type.body, ink]}>{messages.approximate}</Text>
    </>
  );
}

const styles = StyleSheet.create({
  panel: { flexShrink: 1 },
  scroll: { flexGrow: 0 },
  content: { gap: 6 },
  answer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: 14,
  },
  answerSpace: { height: 52 },
  button: { marginVertical: 8 },
});
