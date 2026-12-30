import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Moment, When } from '../core/answers';
import { DAY_SECONDS, plusDays } from '../core/clock';
import { chooseTime, navigation } from '../state/navigation';
import { formatDay } from '../text/format';
import { type, useTheme } from '../theme/theme';
import { Chip } from '../ui/Chip';
import { FullScreen } from '../ui/FullScreen';
import { StopButton } from '../ui/StopButton';
import { useText } from '../ui/useText';
import { Wheel } from './Wheel';

const STEP_MINUTES = 5;
const DAYS = 14;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const MINUTES = Array.from(
  { length: 60 / STEP_MINUTES },
  (_, index) => index * STEP_MINUTES,
);

/** The next multiple of five minutes, which can be on the next day. */
export function roundedUp({ day, second }: Moment): Moment {
  const step = STEP_MINUTES * 60;
  const next = Math.ceil(second / step) * step;
  return next < DAY_SECONDS
    ? { day, second: next }
    : { day: plusDays(day, 1), second: 0 };
}

type Mode = 'now' | When;

export function TimeScreen({ now }: { now: Moment }) {
  const { colors } = useTheme();
  const { messages } = useText();
  const insets = useSafeAreaInsets();
  const { time } = navigation.use();
  const [mode, setMode] = useState<Mode>(time?.when ?? 'leaveAfter');
  const [chosen, setMoment] = useState(() => time?.moment ?? roundedUp(now));
  // The chosen day can end while the application stays open.
  const moment = chosen.day < now.day ? { ...chosen, day: now.day } : chosen;
  const days = Array.from({ length: DAYS }, (_, count) =>
    plusDays(now.day, count),
  );
  const hour = Math.floor(moment.second / 3600);
  const minute = Math.floor(moment.second / 60) % 60;
  const modes: [Mode, string][] = [
    ['now', messages.leaveNowShort],
    ['leaveAfter', messages.leaveAt],
    ['arriveBy', messages.arriveBy],
  ];

  return (
    <FullScreen title={messages.changeTime}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 20 },
        ]}
      >
        <View style={styles.chips}>
          {modes.map(([name, label]) => (
            <Chip
              key={name}
              label={label}
              isOn={mode === name}
              onPress={() => setMode(name)}
            />
          ))}
        </View>
        {mode !== 'now' && (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.days}
              contentContainerStyle={styles.dayList}
            >
              {days.map(day => (
                <Chip
                  key={day}
                  label={formatDay(day, now.day, messages)}
                  isOn={moment.day === day}
                  onPress={() => setMoment({ ...moment, day })}
                />
              ))}
            </ScrollView>
            <View style={styles.wheels}>
              <Wheel
                label={messages.hour}
                values={HOURS}
                value={hour}
                onChange={value =>
                  setMoment(({ day }) => ({
                    day,
                    second: value * 3600 + minute * 60,
                  }))
                }
              />
              <Text style={[type.wheel, { color: colors.text }]}>:</Text>
              <Wheel
                label={messages.minute}
                values={MINUTES}
                value={minute}
                onChange={value =>
                  setMoment(({ day }) => ({
                    day,
                    second: hour * 3600 + value * 60,
                  }))
                }
              />
            </View>
          </>
        )}
        <View style={styles.action}>
          <StopButton
            label={messages.showWays}
            onPress={() =>
              chooseTime(mode === 'now' ? null : { when: mode, moment })
            }
          />
        </View>
      </ScrollView>
    </FullScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    gap: 20,
    paddingHorizontal: 20,
    paddingTop: 12,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  days: { flexGrow: 0, marginHorizontal: -20 },
  dayList: { gap: 8, paddingHorizontal: 20 },
  wheels: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  action: { marginTop: 4 },
});
