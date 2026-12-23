import { StyleSheet, Text, View } from 'react-native';
import { RAIL_OUTLINE, type } from '../theme/theme';
import type { Line } from '../core/answers';
import { inkOver } from './rail';

export function LinePlate({ line }: { line: Line }) {
  return (
    <View style={[styles.plate, { backgroundColor: line.color }]}>
      <Text style={[type.plate, { color: inkOver(line.color) }]}>
        {line.number}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  plate: {
    minWidth: 34,
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 2.5,
    borderColor: RAIL_OUTLINE,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
});
