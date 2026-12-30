import { StyleSheet, Text, View } from 'react-native';
import type { Moment, SpecialDay } from '../core/answers';
import { chooseHoliday } from '../state/navigation';
import { formatDate, formatDay } from '../text/format';
import { type, useTheme } from '../theme/theme';
import { TextButton } from '../ui/Touch';
import { useText } from '../ui/useText';

type Props = {
  specialDays: SpecialDay[];
  isOutsideWindow?: boolean;
  lastDay: string;
  now: Moment;
};

/** Says when the times are not the regular ones of the day. */
export function Notices(props: Props) {
  const { specialDays, isOutsideWindow = false, lastDay, now } = props;
  const { colors } = useTheme();
  const { language, messages } = useText();
  const has = (kind: SpecialDay['kind']) =>
    specialDays.find(special => special.kind === kind);
  // The night before the first day is also outside, and nothing ended.
  const hasEnded = specialDays.some(
    ({ kind, day }) => kind === 'outsideTimetable' && day > lastDay,
  );
  const asSunday = has('holidayAsSunday');
  const asWeekday = has('holidayAsWeekday');
  const nameOf = (day: string) => {
    const name = formatDay(day, now.day, messages);
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
  const lines: string[] = [];
  if (isOutsideWindow) lines.push(messages.outsideWindow);
  if (asSunday) lines.push(messages.holidayAsSunday(nameOf(asSunday.day)));
  if (asWeekday) lines.push(messages.holidayAsWeekday(nameOf(asWeekday.day)));
  if (hasEnded) {
    lines.push(messages.outsideTimetable(formatDate(lastDay, language)));
  }
  if (!lines.length) return null;
  return (
    <View style={[styles.notice, { backgroundColor: colors.background }]}>
      {lines.map(line => (
        <Text key={line} style={[type.body, { color: colors.text }]}>
          {line}
        </Text>
      ))}
      {asSunday && (
        <TextButton
          label={messages.useWeekday}
          onPress={() => chooseHoliday('weekday')}
        />
      )}
      {asWeekday && (
        <TextButton
          label={messages.useSunday}
          onPress={() => chooseHoliday('sunday')}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { borderRadius: 14, padding: 14, gap: 10 },
});
