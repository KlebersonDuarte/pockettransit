import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { type, useTheme } from '../theme/theme';
import type { IconName } from './Icon';
import { Icon } from './Icon';
import { Touch } from './Touch';
import { NameText } from './NameText';

type Props = {
  icon: IconName;
  title: string;
  detail?: string | null;
  onPress: () => void;
  end?: ReactNode;
};

export function Row({ icon, title, detail, onPress, end }: Props) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <View style={styles.grow}>
        <Touch onPress={onPress} style={styles.main}>
          <Icon name={icon} color={colors.structure} />
          <View style={styles.text}>
            <NameText style={[type.strong, { color: colors.text }]}>
              {title}
            </NameText>
            {!!detail && (
              <Text style={[type.small, { color: colors.quiet }]}>
                {detail}
              </Text>
            )}
          </View>
        </Touch>
      </View>
      {end}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  main: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 8,
    borderRadius: 10,
    overflow: 'hidden',
  },
  text: { flex: 1 },
});
