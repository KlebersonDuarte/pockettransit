import { useEffect, useRef } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { type, useTheme } from '../theme/theme';

const ROW = 52;
const LARGEST_TEXT = 1.3;

type Props = {
  label: string;
  values: number[];
  value: number;
  onChange: (value: number) => void;
};

const write = (value: number) => String(value).padStart(2, '0');

export function Wheel({ label, values, value, onChange }: Props) {
  const { colors } = useTheme();
  const scroll = useRef<ScrollViewInstance>(null);
  const index = Math.max(0, values.indexOf(value));
  const settled = useRef(index);

  useEffect(() => {
    if (settled.current === index) return;
    settled.current = index;
    scroll.current?.scrollTo({ y: index * ROW, animated: true });
  }, [index]);

  const settle = (y: number) => {
    const next = Math.min(values.length - 1, Math.max(0, Math.round(y / ROW)));
    settled.current = next;
    if (values[next] !== value) onChange(values[next]);
  };
  const step = (by: number) =>
    onChange(values[(index + by + values.length) % values.length]);

  return (
    <View
      style={styles.wheel}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: write(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={event =>
        step(event.nativeEvent.actionName === 'increment' ? 1 : -1)
      }
    >
      <View
        pointerEvents="none"
        style={[
          styles.window,
          { backgroundColor: colors.background, borderColor: colors.structure },
        ]}
      />
      <ScrollView
        ref={scroll}
        testID={label}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={ROW}
        decelerationRate="fast"
        contentOffset={{ x: 0, y: index * ROW }}
        contentContainerStyle={styles.values}
        onMomentumScrollEnd={event => settle(event.nativeEvent.contentOffset.y)}
        onScrollEndDrag={event => {
          const { contentOffset, velocity } = event.nativeEvent;
          if (!velocity?.y) settle(contentOffset.y);
        }}
      >
        {values.map(other => (
          <Text
            key={other}
            maxFontSizeMultiplier={LARGEST_TEXT}
            onPress={() => onChange(other)}
            style={[
              type.wheel,
              styles.value,
              { color: other === value ? colors.text : colors.quiet },
            ]}
          >
            {write(other)}
          </Text>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wheel: { flex: 1, height: ROW * 3 },
  window: {
    position: 'absolute',
    top: ROW,
    left: 0,
    right: 0,
    height: ROW,
    borderRadius: 14,
    borderWidth: 2.5,
  },
  values: { paddingVertical: ROW },
  value: {
    height: ROW,
    lineHeight: ROW,
    textAlign: 'center',
    textAlignVertical: 'center',
  },
});
