import { useMemo } from 'react';
import { FlatList, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { go } from '../state/navigation';
import { type, useTheme } from '../theme/theme';
import { FullScreen } from '../ui/FullScreen';
import { Row } from '../ui/Row';
import { useText } from '../ui/useText';
import { firstNames, paragraphsOf, readLicenses } from './licenses';

export function LicensesScreen() {
  const { messages } = useText();
  const insets = useSafeAreaInsets();
  return (
    <FullScreen title={messages.licenses}>
      <FlatList
        data={readLicenses()}
        keyExtractor={(_, index) => `${index}`}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 28 },
        ]}
        renderItem={({ item, index }) => {
          const { shown, others } = firstNames(item.names);
          return (
            <Row
              icon="document"
              title={others ? messages.andOthers(shown, others) : shown}
              detail={item.license}
              onPress={() => go({ name: 'license', index })}
            />
          );
        }}
      />
    </FullScreen>
  );
}

export function LicenseScreen({ index }: { index: number }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { license, names, text } = readLicenses()[index];
  const paragraphs = useMemo(() => paragraphsOf(text), [text]);
  return (
    <FullScreen title={license}>
      <FlatList
        data={paragraphs}
        keyExtractor={(_, position) => `${position}`}
        contentContainerStyle={[
          styles.content,
          styles.reading,
          { paddingBottom: insets.bottom + 28 },
        ]}
        ListHeaderComponent={
          <Text style={[type.strong, { color: colors.text }]}>
            {names.join(', ')}
          </Text>
        }
        renderItem={({ item }) => (
          <Text style={[type.small, { color: colors.text }]}>{item}</Text>
        )}
      />
    </FullScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 20,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  reading: { gap: 12 },
});
