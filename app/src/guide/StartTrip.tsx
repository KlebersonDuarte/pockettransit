import { Text } from 'react-native';
import type { Moment, TripOption } from '../core/answers';
import { secondsBetween } from '../core/clock';
import { go } from '../state/navigation';
import { formatTime } from '../text/format';
import { type, useTheme } from '../theme/theme';
import { StopButton } from '../ui/StopButton';
import { showToast } from '../ui/toast';
import { useText } from '../ui/useText';
import type { Course } from './course';
import { beginTrip, guide, isRunning } from './guideState';
import { canStartAtOnce } from './PreparePanel';

const EARLIEST_SECONDS = 3_600;

type Props = {
  option: TripOption;
  day: string;
  now: Moment;
  course: Course | null;
};

export function StartTrip({ option, day, now, course }: Props) {
  const { colors } = useTheme();
  const { messages } = useText();
  const isReplacing = isRunning(guide.use());
  const second = secondsBetween({ day, second: 0 }, now);
  const opens = option.departure - EARLIEST_SECONDS;
  if (second < opens) {
    return (
      <Text style={[type.body, { color: colors.quiet }]}>
        {messages.alertFrom(formatTime(opens, day, now.day, messages))}
      </Text>
    );
  }
  const start = () => {
    if (!course) return;
    if (!canStartAtOnce()) return go({ name: 'prepare', option, day });
    beginTrip(course).catch(() => showToast(messages.failures.unexpected));
  };
  return (
    <StopButton
      label={isReplacing ? messages.replaceTrip : messages.alertMe}
      onPress={start}
    />
  );
}
