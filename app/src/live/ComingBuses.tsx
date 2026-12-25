import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { Messages } from '../text/messages';
import { METAL, RAIL_OUTLINE, type, useTheme } from '../theme/theme';
import { Icon } from '../ui/Icon';
import { Touch } from '../ui/Touch';
import { useText } from '../ui/useText';
import { useAge } from './useAge';
import type { ComingBus } from './useComing';

const AT_STOP_METERS = 60;
const SHOWN_STOPS = 8;

export function placeOf(bus: ComingBus, messages: Messages): string {
  if (bus.isWaiting) return messages.notLeftYet;
  if (bus.meters < AT_STOP_METERS) return messages.atYourStop;
  return bus.stopsAway <= 1
    ? messages.yourStopNext
    : messages.stopsAway(bus.stopsAway - 1);
}

/** How much of the way to the stop is behind the bus, from 0 to 1. */
export function approachOf({ stopsAway, meters }: ComingBus): number {
  if (meters < AT_STOP_METERS) return 1;
  return 1 - Math.min(Math.max(stopsAway, 0.5), SHOWN_STOPS) / SHOWN_STOPS;
}

type Props = {
  buses: ComingBus[];
  looked: string | null;
  onLook: (bus: ComingBus) => void;
};

export function ComingBuses({ buses, looked, onLook }: Props) {
  if (!buses.length) return null;
  return (
    <Animated.View
      entering={FadeIn.duration(240)}
      exiting={FadeOut.duration(160)}
      layout={LinearTransition.duration(220)}
    >
      {buses.map((bus, index) => (
        <Coming
          key={bus.vehicle}
          bus={bus}
          isNearest={index === 0}
          isLooked={bus.vehicle === looked}
          onPress={() => onLook(bus)}
        />
      ))}
    </Animated.View>
  );
}

type ComingProps = {
  bus: ComingBus;
  isNearest: boolean;
  isLooked: boolean;
  onPress: () => void;
};

function Coming({ bus, isNearest, isLooked, onPress }: ComingProps) {
  const { colors } = useTheme();
  const { messages } = useText();
  const age = messages.seenAgo(useAge(bus));
  const place = placeOf(bus, messages);
  return (
    <Animated.View
      entering={FadeIn.duration(240)}
      layout={LinearTransition.duration(220)}
    >
      <Touch
        accessibilityLabel={`${place}, ${age}`}
        accessibilityHint={isLooked ? messages.seeTrip : messages.seeBus}
        accessibilityState={{ selected: isLooked }}
        onPress={onPress}
        style={[styles.bus, isLooked && { backgroundColor: colors.pressed }]}
      >
        <View style={styles.facts}>
          {!isNearest && <Icon name="bus" color={colors.live} size={18} />}
          <Text
            style={[
              isNearest ? type.strong : type.body,
              styles.place,
              { color: colors.live },
            ]}
          >
            {place}
          </Text>
          <Text style={[type.small, { color: colors.quiet }]}>{age}</Text>
        </View>
        {isNearest && <Approach bus={bus} />}
      </Touch>
    </Animated.View>
  );
}

function Approach({ bus }: { bus: ComingBus }) {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const target = approachOf(bus);
  const place = useSharedValue(target);
  useEffect(() => {
    place.value = reducedMotion
      ? target
      : withTiming(target, {
          duration: 900,
          easing: Easing.out(Easing.cubic),
        });
  }, [place, target, reducedMotion]);
  const moving = useAnimatedStyle(() => ({ left: `${place.value * 100}%` }));
  return (
    <View style={styles.approach}>
      <View style={[styles.wire, { backgroundColor: colors.live }]} />
      <View style={styles.stops}>
        {Array.from({ length: SHOWN_STOPS }, (_, index) => (
          <View
            key={index}
            style={[
              styles.stop,
              { borderColor: colors.live, backgroundColor: colors.sheet },
            ]}
          />
        ))}
        <View style={styles.yours} />
      </View>
      <View style={styles.road} pointerEvents="none">
        <Animated.View
          testID="approach"
          style={[styles.badge, { backgroundColor: colors.live }, moving]}
        >
          <Icon name="bus" color={colors.onLive} size={18} />
        </Animated.View>
      </View>
    </View>
  );
}

const BADGE = 30;

const styles = StyleSheet.create({
  bus: {
    minHeight: 48,
    justifyContent: 'center',
    gap: 6,
    borderRadius: 10,
    paddingVertical: 6,
    marginHorizontal: -8,
    paddingHorizontal: 8,
    overflow: 'hidden',
  },
  facts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
  },
  place: { flexGrow: 1, flexShrink: 1 },
  approach: { height: BADGE, justifyContent: 'center' },
  wire: {
    position: 'absolute',
    left: BADGE / 2,
    right: BADGE / 2,
    height: 4,
  },
  stops: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginLeft: BADGE / 2 - 5,
    marginRight: BADGE / 2 - 9,
  },
  stop: { width: 10, height: 10, borderRadius: 5, borderWidth: 2.5 },
  yours: {
    width: 18,
    height: 26,
    borderRadius: 4,
    borderWidth: 3,
    borderColor: RAIL_OUTLINE,
    backgroundColor: METAL,
  },
  road: { position: 'absolute', left: 0, right: BADGE },
  badge: {
    position: 'absolute',
    top: -BADGE / 2,
    width: BADGE,
    height: BADGE,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
