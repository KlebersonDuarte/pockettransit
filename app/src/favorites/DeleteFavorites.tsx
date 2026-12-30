import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { type, useTheme } from '../theme/theme';
import { StopButton } from '../ui/StopButton';
import { showToast } from '../ui/toast';
import { TextButton } from '../ui/Touch';
import { useText } from '../ui/useText';
import { deleteFavorites, favorites, hasFavorites } from './favorites';

export function DeleteFavorites() {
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
          setIsAsking(false);
          showToast(messages.deleted);
        }}
      />
      <TextButton label={messages.cancel} onPress={() => setIsAsking(false)} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  start: { alignSelf: 'flex-start' },
  asking: { borderRadius: 16, padding: 16, gap: 12 },
});
