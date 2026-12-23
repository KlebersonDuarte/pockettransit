import { useCallback, useState } from 'react';
import {
  Keyboard,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { FoundPlace, Point } from '../core/answers';
import { favorites } from '../favorites/favorites';
import type { Field, Spot } from '../state/navigation';
import { go, navigation } from '../state/navigation';
import { type, useTheme } from '../theme/theme';
import { FullScreen } from '../ui/FullScreen';
import { Icon, iconOf } from '../ui/Icon';
import { Row } from '../ui/Row';
import { IconButton, TextButton } from '../ui/Touch';
import { useText } from '../ui/useText';
import { assignSpot } from './chosen';
import { useMyLocation } from './useMyLocation';
import { useSearch } from './useSearch';

const LONGEST_TEXT = 100;

export function SearchScreen({ field }: { field: Field }) {
  const { colors } = useTheme();
  const { messages } = useText();
  const insets = useSafeAreaInsets();
  const { from } = navigation.use();
  const [text, setText] = useState('');
  const found = useSearch(text, from);
  const title = {
    to: messages.whereTo,
    from: messages.whereFrom,
    home: messages.setHome,
    work: messages.setWork,
  }[field];

  const choose = (spot: Spot) => {
    Keyboard.dismiss();
    assignSpot(field, spot, messages);
  };

  return (
    <FullScreen title={title}>
      <View
        style={[
          styles.field,
          { backgroundColor: colors.background, borderColor: colors.structure },
        ]}
      >
        <Icon name="search" color={colors.structure} />
        <TextInput
          autoFocus
          value={text}
          onChangeText={setText}
          maxLength={LONGEST_TEXT}
          placeholder={messages.searchHint}
          placeholderTextColor={colors.quiet}
          accessibilityLabel={title}
          selectionColor={colors.structure}
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={() => {
            const first = found?.places[0];
            if (first && found.text === text.trim()) choose(first);
          }}
          style={[type.body, styles.input, { color: colors.text }]}
        />
        {text !== '' && (
          <IconButton
            icon="close"
            label={messages.clear}
            onPress={() => setText('')}
          />
        )}
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[
          styles.results,
          { paddingBottom: insets.bottom + 24 },
        ]}
      >
        {found ? (
          <Results found={found.places} text={found.text} onChoose={choose} />
        ) : (
          <Suggestions field={field} onChoose={choose} />
        )}
      </ScrollView>
    </FullScreen>
  );
}

type ResultsProps = {
  found: FoundPlace[];
  text: string;
  onChoose: (spot: Spot) => void;
};

function Results({ found, text, onChoose }: ResultsProps) {
  const { colors } = useTheme();
  const { messages } = useText();
  if (!found.length) {
    return (
      <Text
        accessibilityLiveRegion="polite"
        style={[type.body, styles.message, { color: colors.text }]}
      >
        {messages.nothingFound(text)}
      </Text>
    );
  }
  return (
    <>
      {found.map((place, index) => (
        <Animated.View
          key={`${place.kind}-${place.name}-${place.lat}-${place.lon}`}
          entering={FadeInDown.duration(180).delay(Math.min(index, 8) * 18)}
        >
          <Row
            icon={iconOf(place.kind)}
            title={place.name}
            detail={[messages.kinds[place.kind], place.neighbourhood]
              .filter(Boolean)
              .join(', ')}
            onPress={() =>
              onChoose({ name: place.name, lat: place.lat, lon: place.lon })
            }
          />
        </Animated.View>
      ))}
    </>
  );
}

type SuggestionsProps = { field: Field; onChoose: (spot: Spot) => void };

function Suggestions({ field, onChoose }: SuggestionsProps) {
  const { messages } = useText();
  const { home, work, places } = favorites.use();
  const isEnd = field === 'from' || field === 'to';
  return (
    <Animated.View entering={FadeIn.duration(200)}>
      {field !== 'to' && <MyLocation onChoose={onChoose} />}
      <Row
        icon="point"
        title={messages.onMap}
        onPress={() => {
          Keyboard.dismiss();
          go({ name: 'pick', field });
        }}
      />
      {isEnd && home && (
        <Row
          icon="home"
          title={messages.home}
          detail={home.name}
          onPress={() => onChoose(home)}
        />
      )}
      {isEnd && work && (
        <Row
          icon="work"
          title={messages.work}
          detail={work.name}
          onPress={() => onChoose(work)}
        />
      )}
      {places.map(place => (
        <Row
          key={JSON.stringify(place)}
          icon="star"
          title={place.name}
          onPress={() => onChoose(place)}
        />
      ))}
    </Animated.View>
  );
}

function MyLocation({ onChoose }: { onChoose: (spot: Spot) => void }) {
  const { colors } = useTheme();
  const { messages } = useText();
  const found = useCallback(
    ({ lat, lon }: Point) =>
      onChoose({ name: messages.myLocation, lat, lon, isHere: true }),
    [messages, onChoose],
  );
  const { state, start } = useMyLocation(found);
  const isLocating = state.status === 'locating';
  return (
    <>
      <Row
        icon="here"
        title={isLocating ? messages.locating : messages.myLocation}
        detail={messages.locationWhy}
        onPress={start}
      />
      {state.status === 'failed' && (
        <Animated.View
          entering={FadeInDown.duration(200)}
          style={styles.failed}
        >
          <Text
            accessibilityRole="alert"
            style={[type.body, { color: colors.text }]}
          >
            {messages.failures[state.failure]}
          </Text>
          {state.isBlocked && (
            <TextButton
              label={messages.openSettings}
              onPress={() => Linking.openSettings()}
            />
          )}
        </Animated.View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    paddingLeft: 16,
    paddingRight: 5,
    borderRadius: 16,
    borderWidth: 2.5,
  },
  input: { flex: 1, paddingVertical: 10 },
  results: { paddingHorizontal: 20, paddingTop: 10 },
  message: { paddingVertical: 16 },
  failed: { gap: 12, paddingBottom: 12 },
});
