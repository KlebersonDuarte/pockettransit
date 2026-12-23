import type { ReactNode } from 'react';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';
import { Pressable, StyleSheet, Text } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { type, useTheme } from '../theme/theme';
import type { IconName } from './Icon';
import { Icon } from './Icon';

type TouchProps = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/** A touch area that gives a little under the finger. */
export function Touch({ style, children, ...props }: TouchProps) {
  const { colors } = useTheme();
  const scale = useSharedValue(1);
  const giving = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));
  return (
    <Pressable
      accessibilityRole="button"
      android_ripple={{ color: colors.line, foreground: true }}
      {...props}
      onPressIn={() => {
        scale.value = withTiming(0.975, { duration: 80 });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 12, stiffness: 300 });
      }}
    >
      <Animated.View style={[style, giving]}>{children}</Animated.View>
    </Pressable>
  );
}

type IconButtonProps = {
  icon: IconName;
  label: string;
  onPress: () => void;
  isOn?: boolean;
  isRaised?: boolean;
};

export function IconButton(props: IconButtonProps) {
  const { icon, label, onPress, isOn, isRaised = false } = props;
  const { colors } = useTheme();
  return (
    <Touch
      accessibilityLabel={label}
      accessibilityState={isOn === undefined ? undefined : { selected: isOn }}
      onPress={onPress}
      style={[
        styles.icon,
        isRaised && [
          styles.raised,
          { backgroundColor: colors.sheet, borderColor: colors.line },
        ],
      ]}
    >
      <Icon name={icon} color={colors.structure} isFilled={isOn} />
    </Touch>
  );
}

type TextButtonProps = {
  icon?: IconName;
  label: string;
  onPress: () => void;
};

export function TextButton({ icon, label, onPress }: TextButtonProps) {
  const { colors } = useTheme();
  return (
    <Touch
      onPress={onPress}
      style={[styles.text, { borderColor: colors.line }]}
    >
      {icon && <Icon name={icon} color={colors.structure} size={22} />}
      <Text style={[type.strong, styles.label, { color: colors.structure }]}>
        {label}
      </Text>
    </Touch>
  );
}

const styles = StyleSheet.create({
  icon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  raised: { borderWidth: 1.5 },
  text: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  label: { flexShrink: 1 },
});
