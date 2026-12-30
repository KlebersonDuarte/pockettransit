import { useRef } from 'react';
import { Text } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { FoundPlace, Point } from '../core/answers';
import type { Field } from '../state/navigation';
import { currentScreen, goBack, navigation } from '../state/navigation';
import { type, useTheme } from '../theme/theme';
import { Panel } from '../ui/Panel';
import { StopButton } from '../ui/StopButton';
import { TextButton } from '../ui/Touch';
import { useText } from '../ui/useText';
import { assignSpot } from './chosen';
import { NameText } from '../ui/NameText';

export type Picked = { point: Point; near: FoundPlace | null };

type Props = {
  field: Field;
  picked: Picked | null;
  /** The map can still be moving. */
  onRead: () => Promise<Picked | null>;
};

export function PickPanel({ field, picked, onRead }: Props) {
  const { colors } = useTheme();
  const { messages } = useText();
  const isBusy = useRef(false);
  const nameOf = (place: Picked | null) =>
    place?.near ? messages.near(place.near.name) : messages.mapPoint;
  const name = nameOf(picked);
  const choose = async () => {
    if (isBusy.current) return;
    isBusy.current = true;
    const place = (await onRead().catch(() => null)) ?? picked;
    isBusy.current = false;
    const isStillHere = currentScreen(navigation.get()).name === 'pick';
    if (place && isStillHere)
      assignSpot(field, { name: nameOf(place), ...place.point }, messages);
  };
  return (
    <Panel>
      <Text style={[type.body, { color: colors.quiet }]}>
        {messages.moveMap}
      </Text>
      <Animated.View key={name} entering={FadeIn.duration(180)}>
        <NameText
          accessibilityLiveRegion="polite"
          style={[type.title, { color: colors.text }]}
        >
          {name}
        </NameText>
      </Animated.View>
      <StopButton label={messages.usePoint} onPress={choose} />
      <TextButton label={messages.back} onPress={goBack} />
    </Panel>
  );
}
