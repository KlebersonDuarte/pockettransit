import { StyleSheet, Text } from 'react-native';
import { type, useTheme } from '../theme/theme';
import { Touch } from './Touch';

type ChipProps = {
  label: string;
  spokenLabel?: string;
  isOn: boolean;
  onPress: () => void;
};

export function Chip({ label, spokenLabel, isOn, onPress }: ChipProps) {
  const { colors } = useTheme();
  return (
    <Touch
      accessibilityLabel={spokenLabel}
      accessibilityState={{ selected: isOn }}
      onPress={onPress}
      style={[
        styles.chip,
        { borderColor: isOn ? colors.structure : colors.line },
        isOn && { backgroundColor: colors.structure },
      ]}
    >
      <Text style={[type.strong, { color: isOn ? colors.sheet : colors.text }]}>
        {label}
      </Text>
    </Touch>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 2,
    overflow: 'hidden',
  },
});
