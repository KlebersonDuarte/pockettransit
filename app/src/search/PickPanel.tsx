import { Text } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { FoundPlace, Point } from '../core/answers';
import type { Field } from '../state/navigation';
import { goBack } from '../state/navigation';
import { type, useTheme } from '../theme/theme';
import { Panel } from '../ui/Panel';
import { StopButton } from '../ui/StopButton';
import { TextButton } from '../ui/Touch';
import { useText } from '../ui/useText';
import { assignSpot } from './chosen';

export type Picked = { point: Point; near: FoundPlace | null };

type Props = { field: Field; picked: Picked | null };

export function PickPanel({ field, picked }: Props) {
  const { colors } = useTheme();
  const { messages } = useText();
  const name = picked?.near
    ? messages.near(picked.near.name)
    : messages.mapPoint;
  return (
    <Panel>
      <Text style={[type.body, { color: colors.quiet }]}>
        {messages.moveMap}
      </Text>
      <Animated.View key={name} entering={FadeIn.duration(180)}>
        <Text
          accessibilityLiveRegion="polite"
          style={[type.title, { color: colors.text }]}
        >
          {name}
        </Text>
      </Animated.View>
      <StopButton
        label={messages.usePoint}
        onPress={() =>
          picked && assignSpot(field, { name, ...picked.point }, messages)
        }
      />
      <TextButton label={messages.back} onPress={goBack} />
    </Panel>
  );
}
