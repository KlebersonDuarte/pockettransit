import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import type { Departures, LineDepartures, Moment } from '../core/answers';
import { secondsBetween } from '../core/clock';
import type { Failure } from '../core/transitCore';
import { departuresOf, failureOf } from '../core/transitCore';
import {
  favorites,
  isFavoritePlace,
  togglePlace,
} from '../favorites/favorites';
import { chooseSpot, goBack, navigation } from '../state/navigation';
import { formatTime, marked, spoken } from '../text/format';
import { type, useTheme } from '../theme/theme';
import { LinePlate } from '../trip/LinePlate';
import { Notices } from '../trip/Notices';
import { Icon } from '../ui/Icon';
import { Panel } from '../ui/Panel';
import { StopButton } from '../ui/StopButton';
import { showToast } from '../ui/toast';
import { IconButton, TextButton } from '../ui/Touch';
import { useLayout } from '../ui/useLayout';
import { useText } from '../ui/useText';
import { NameText } from '../ui/NameText';

const SOON_SECONDS = 3600;

type Answer = { departures: Departures; moment: Moment };

export function useDepartures(stop: number | null, now: Moment) {
  const { holiday } = navigation.use();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const { day } = now;
  const minute = Math.floor(now.second / 60);

  useEffect(() => {
    if (stop === null) return;
    let isCurrent = true;
    const moment = { day, second: minute * 60 };
    departuresOf(stop, moment, holiday).then(
      departures => {
        if (!isCurrent) return;
        setAnswer({ departures, moment });
        setFailure(null);
      },
      error => isCurrent && setFailure(failureOf(error)),
    );
    return () => {
      isCurrent = false;
    };
  }, [stop, day, minute, holiday]);

  const isAnswered = answer?.departures.stop.stop === stop;
  return { answer: isAnswered ? answer : null, failure };
}

type Props = {
  answer: Answer | null;
  failure: Failure | null;
  now: Moment;
  lastDay: string;
};

export function StopPanel({ answer, failure, now, lastDay }: Props) {
  const { colors } = useTheme();
  const { messages } = useText();
  const saved = favorites.use();
  const ink = { color: colors.text };
  const stop = answer?.departures.stop;
  const spot = stop && { name: stop.name, lat: stop.lat, lon: stop.lon };
  const isSaved = spot ? isFavoritePlace(saved, spot) : false;
  const wheelchair = answer?.departures.wheelchair;

  return (
    <Panel
      header={
        <View style={styles.header}>
          <IconButton icon="back" label={messages.back} onPress={goBack} />
          <NameText
            accessibilityRole="header"
            style={[type.title, styles.grow, ink]}
          >
            {stop?.name ?? messages.stop}
          </NameText>
          {spot && (
            <IconButton
              icon="star"
              isOn={isSaved}
              label={isSaved ? messages.forgetPlace : messages.savePlace}
              onPress={() => {
                if (!togglePlace(spot)) showToast(messages.favoritesFull);
              }}
            />
          )}
        </View>
      }
    >
      {failure && (
        <Text accessibilityRole="alert" style={[type.body, ink]}>
          {messages.failures[failure]}
        </Text>
      )}
      {typeof wheelchair === 'boolean' && (
        <View style={styles.wheelchair}>
          <Icon name="wheelchair" color={colors.structure} />
          <Text style={[type.body, styles.grow, ink]}>
            {wheelchair ? messages.wheelchairYes : messages.wheelchairNo}
          </Text>
        </View>
      )}
      {answer && spot && (
        <>
          <Notices
            specialDays={answer.departures.specialDays}
            lastDay={lastDay}
            now={now}
          />
          <Text accessibilityRole="header" style={[type.strong, ink]}>
            {messages.nextBuses}
          </Text>
          {answer.departures.lines.length === 0 && (
            <Text style={[type.body, ink]}>{messages.noBuses}</Text>
          )}
          {answer.departures.lines.map((line, index) => (
            <Animated.View
              key={`${line.line.number}-${line.headsign}`}
              entering={FadeInDown.duration(200).delay(Math.min(index, 8) * 30)}
            >
              <Departing line={line} moment={answer.moment} now={now} />
            </Animated.View>
          ))}
          <StopButton
            label={messages.goHere}
            onPress={() => chooseSpot('to', spot)}
          />
          <TextButton
            label={messages.leaveHere}
            onPress={() => chooseSpot('from', spot)}
          />
        </>
      )}
    </Panel>
  );
}

type DepartingProps = { line: LineDepartures; moment: Moment; now: Moment };

function Departing({ line, moment, now }: DepartingProps) {
  const { colors } = useTheme();
  const { messages } = useText();
  const { fontScale } = useLayout();
  const { day } = moment;
  const elapsed = secondsBetween({ day, second: 0 }, now);
  const [first] = line.times;
  if (!first) return null;
  const written = line.times.map(({ second, isEstimated }) => {
    const time = formatTime(second, day, now.day, messages);
    return {
      shown: marked(time, isEstimated),
      spoken: spoken(time, isEstimated, messages),
    };
  });
  const [next, ...later] = written;
  const left = first.second - elapsed;
  return (
    <View accessible style={[styles.departing, { borderColor: colors.line }]}>
      <View style={styles.plate}>
        <LinePlate line={line.line} />
      </View>
      <View style={[styles.towards, { flexBasis: 110 * fontScale }]}>
        <NameText style={[type.strong, { color: colors.text }]}>
          {line.headsign || line.line.name}
        </NameText>
        {later.length > 0 && (
          <Text
            accessibilityLabel={messages.then(
              later.map(time => time.spoken).join(', '),
            )}
            style={[type.small, { color: colors.quiet }]}
          >
            {messages.then(later.map(time => time.shown).join(', '))}
          </Text>
        )}
      </View>
      <View style={styles.next}>
        <Text
          accessibilityLabel={next!.spoken}
          style={[type.time, { color: colors.text }]}
        >
          {next!.shown}
        </Text>
        {left < SOON_SECONDS && (
          <Text style={[type.small, { color: colors.structure }]}>
            {messages.inMinutes(Math.floor(left / 60))}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: -12,
  },
  wheelchair: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  departing: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: 12,
    paddingBottom: 12,
    borderBottomWidth: 1.5,
  },
  plate: { minWidth: 58, alignItems: 'flex-start' },
  towards: { flexGrow: 1, flexShrink: 1 },
  next: { flexShrink: 1, alignItems: 'flex-end', marginLeft: 'auto' },
});
