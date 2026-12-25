import { useEffect } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type, useTheme } from '../theme/theme';
import { FullScreen } from '../ui/FullScreen';
import { SeatFabric } from '../ui/SeatFabric';
import { useText } from '../ui/useText';
import { CityList } from './CityList';
import { forgetChoice, readCities } from './cities';

export function CitiesScreen() {
  const { colors } = useTheme();
  const { messages } = useText();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    readCities();
    return forgetChoice;
  }, []);
  return (
    <FullScreen title={messages.changeCity}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 28 },
        ]}
      >
        <View style={styles.fabric}>
          <SeatFabric />
        </View>
        <CityList />
        <Text style={[type.small, { color: colors.quiet }]}>
          {messages.downloadPrivacy}
        </Text>
      </ScrollView>
    </FullScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 24,
    paddingHorizontal: 20,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  fabric: { height: 72, marginHorizontal: -20, overflow: 'hidden' },
});
