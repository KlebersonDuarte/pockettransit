import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import type {
  Moment,
  NoPlanReason,
  SpecialDay,
  TripOption,
} from '../core/answers';
import { secondsBetween } from '../core/clock';
import type { City } from '../core/transitCore';
import type { Navigation, Spot } from '../state/navigation';
import {
  chooseHoliday,
  go,
  goToStart,
  navigation,
  swapEnds,
} from '../state/navigation';
import {
  formatDate,
  formatDay,
  formatDistance,
  formatDuration,
  formatTime,
  dayOf,
} from '../text/format';
import { RAIL, type, useTheme } from '../theme/theme';
import { Panel } from '../ui/Panel';
import { StopButton } from '../ui/StopButton';
import { IconButton, TextButton, Touch } from '../ui/Touch';
import { useText } from '../ui/useText';
import { Handrail } from './Handrail';
import type { OptionsAnswer } from './journeys';
import {
  durationOf,
  isEstimated,
  piecesOf,
  remarksOf,
  stillPossible,
} from './journeys';
import type { Plan } from './plan';
import { calculate, isOld, isSamePlace, keyOf, plan, searchOf } from './plan';

const FIRST_WAYS = 5;
const NEXT_TIMES = 3;
const LONGEST_WALK_SECONDS = 3600;

type Props = { city: City; now: Moment };

export function WaysPanel({ city, now }: Props) {
  const state = navigation.use();
  const current = plan.use();
  const search = searchOf(state);
  const isSame = search !== null && isSamePlace(search.from, search.to);
  const isCurrent =
    search !== null && !isSame && current?.key === keyOf(search);

  useEffect(() => {
    if (!search || isSame) return;
    if (!isCurrent || isOld(current!, search, now)) {
      calculate(search, city.timeZone);
    }
  });

  if (!search) return null;
  return (
    <Panel header={<Ends state={state} now={now} />}>
      {isSame ? (
        <SamePlace />
      ) : isCurrent && current ? (
        <Answer
          key={current.key}
          city={city}
          current={current}
          now={now}
          search={state}
        />
      ) : (
        <Calculating />
      )}
    </Panel>
  );
}

function Ends({ state, now }: { state: Navigation; now: Moment }) {
  const { colors } = useTheme();
  const { messages } = useText();
  return (
    <View style={styles.ends}>
      <View style={styles.row}>
        <IconButton icon="back" label={messages.back} onPress={goToStart} />
        <View style={[styles.fields, { backgroundColor: colors.background }]}>
          <End field="from" spot={state.from} />
          <View style={[styles.division, { backgroundColor: colors.line }]} />
          <End field="to" spot={state.to} />
        </View>
        <IconButton icon="swap" label={messages.swap} onPress={swapEnds} />
      </View>
      <TextButton
        icon="clock"
        label={timeText(state, now, messages)}
        onPress={() => go({ name: 'time' })}
      />
    </View>
  );
}

function timeText(
  { time }: Navigation,
  now: Moment,
  messages: ReturnType<typeof useText>['messages'],
): string {
  if (!time) return messages.leaveNow;
  const { day, second } = time.moment;
  const write =
    time.when === 'arriveBy' ? messages.arrivingOn : messages.leavingOn;
  return write(
    formatDay(day, now.day, messages),
    formatTime(second, day, day, messages),
  );
}

function End({ field, spot }: { field: 'from' | 'to'; spot: Spot | null }) {
  const { colors } = useTheme();
  const { messages } = useText();
  return (
    <Touch
      accessibilityLabel={`${messages[field]}: ${spot?.name}`}
      onPress={() => go({ name: 'search', field })}
      style={styles.end}
    >
      <Text style={[type.small, styles.endLabel, { color: colors.quiet }]}>
        {messages[field]}
      </Text>
      <Text
        numberOfLines={2}
        style={[type.strong, styles.grow, { color: colors.text }]}
      >
        {spot?.name}
      </Text>
    </Touch>
  );
}

function SamePlace() {
  const { colors } = useTheme();
  const { messages } = useText();
  return (
    <>
      <Text
        accessibilityRole="alert"
        style={[type.title, { color: colors.text }]}
      >
        {messages.samePlace}
      </Text>
      <StopButton
        label={messages.changeDestination}
        onPress={() => go({ name: 'search', field: 'to' })}
      />
    </>
  );
}

function Calculating() {
  const { colors } = useTheme();
  const { messages } = useText();
  const light = useSharedValue(1);
  useEffect(() => {
    light.value = withRepeat(
      withSequence(
        withTiming(0.4, { duration: 500 }),
        withTiming(1, { duration: 500 }),
      ),
      -1,
    );
  }, [light]);
  const shining = useAnimatedStyle(() => ({ opacity: light.value }));
  return (
    <Animated.View
      entering={FadeIn.delay(180).duration(200)}
      style={styles.calculating}
    >
      <Animated.View style={[styles.waitingRail, shining]} />
      <Text
        accessibilityLiveRegion="polite"
        style={[type.body, { color: colors.text }]}
      >
        {messages.calculating}
      </Text>
    </Animated.View>
  );
}

type AnswerProps = {
  city: City;
  current: Plan;
  now: Moment;
  search: Navigation;
};

function Answer({ city, current, now, search }: AnswerProps) {
  const { colors } = useTheme();
  const { messages } = useText();
  const { answer, failure } = current;
  if (failure) {
    return (
      <>
        <Text
          accessibilityRole="alert"
          style={[type.body, { color: colors.text }]}
        >
          {messages.failures[failure]}
        </Text>
        <StopButton
          label={messages.tryAgain}
          onPress={() => {
            const again = searchOf(search);
            if (again) calculate(again, city.timeZone);
          }}
        />
      </>
    );
  }
  if (!answer) return <Calculating />;
  if (answer.result === 'none')
    return <NoWay reason={answer.reason} answer={answer} />;
  return <Ways answer={answer} city={city} current={current} now={now} />;
}

const NEXT_STEP: Record<NoPlanReason, 'from' | 'to' | 'time'> = {
  originOutsideCity: 'from',
  noStopNearOrigin: 'from',
  destinationOutsideCity: 'to',
  noStopNearDestination: 'to',
  walkIsBetter: 'to',
  noService: 'time',
  cancelled: 'time',
};

type NoWayProps = {
  reason: NoPlanReason;
  answer: { walk: { meters: number; seconds: number } | null };
};

function NoWay({ reason, answer }: NoWayProps) {
  const { colors } = useTheme();
  const { language, messages } = useText();
  const next = NEXT_STEP[reason];
  const labels = {
    from: messages.changeOrigin,
    to: messages.changeDestination,
    time: messages.changeTime,
  };
  const { walk } = answer;
  return (
    <Animated.View entering={FadeInDown.duration(240)} style={styles.noWay}>
      <Text
        accessibilityRole="alert"
        style={[type.title, { color: colors.text }]}
      >
        {messages.reasons[reason]}
      </Text>
      {walk && walk.seconds <= LONGEST_WALK_SECONDS && (
        <Text style={[type.body, { color: colors.text }]}>
          {messages.wholeWalk(
            formatDuration(walk.seconds, messages),
            formatDistance(walk.meters, language),
          )}
        </Text>
      )}
      <StopButton
        label={labels[next]}
        onPress={() =>
          go(
            next === 'time'
              ? { name: 'time' }
              : { name: 'search', field: next },
          )
        }
      />
    </Animated.View>
  );
}

type WaysProps = {
  answer: OptionsAnswer;
  city: City;
  current: Plan;
  now: Moment;
};

function Ways({ answer, city, current, now }: WaysProps) {
  const { colors } = useTheme();
  const { language, messages } = useText();
  const [isComplete, setIsComplete] = useState(false);
  const { day } = current.moment;
  const elapsed = secondsBetween({ day, second: 0 }, now);
  const journeys = useMemo(
    () =>
      current.isAhead
        ? stillPossible(answer.journeys, elapsed)
        : answer.journeys,
    [answer, current.isAhead, elapsed],
  );
  const remarks = useMemo(() => remarksOf(journeys), [journeys]);
  const shown = isComplete ? journeys : journeys.slice(0, FIRST_WAYS);
  const hidden = journeys.length - shown.length;

  if (!journeys.length) {
    return (
      <>
        <Text style={[type.title, { color: colors.text }]}>
          {messages.leftAlready}
        </Text>
        <StopButton
          label={messages.changeTime}
          onPress={() => go({ name: 'time' })}
        />
      </>
    );
  }
  return (
    <>
      <Notices answer={answer} city={city} now={now} />
      {shown.map((options, index) => (
        <WayCard
          key={options[0].steps
            .map(step => (step.step === 'ride' ? step.line.number : ''))
            .join('-')
            .concat(String(index))}
          index={index}
          options={options}
          remark={remarks[index].map(name => messages.remarks[name]).join(', ')}
          day={day}
          today={now.day}
        />
      ))}
      {hidden > 0 && (
        <TextButton
          icon="more"
          label={messages.moreWays(hidden)}
          onPress={() => setIsComplete(true)}
        />
      )}
      {answer.walk.seconds <= LONGEST_WALK_SECONDS && (
        <Text style={[type.body, { color: colors.text }]}>
          {messages.wholeWalk(
            formatDuration(answer.walk.seconds, messages),
            formatDistance(answer.walk.meters, language),
          )}
        </Text>
      )}
    </>
  );
}

type NoticesProps = { answer: OptionsAnswer; city: City; now: Moment };

function Notices({ answer, city, now }: NoticesProps) {
  const { colors } = useTheme();
  const { language, messages } = useText();
  const has = (kind: SpecialDay['kind']) =>
    answer.specialDays.find(special => special.kind === kind);
  const asSunday = has('holidayAsSunday');
  const asWeekday = has('holidayAsWeekday');
  const outside = has('outsideTimetable');
  const nameOf = (day: string) => {
    const name = formatDay(day, now.day, messages);
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
  const lines: string[] = [];
  if (answer.isOutsideWindow) lines.push(messages.outsideWindow);
  if (asSunday) lines.push(messages.holidayAsSunday(nameOf(asSunday.day)));
  if (asWeekday) lines.push(messages.holidayAsWeekday(nameOf(asWeekday.day)));
  if (outside) {
    const { lastDay } = city.manifest;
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

type WayCardProps = {
  index: number;
  options: TripOption[];
  remark: string;
  day: string;
  today: string;
};

function WayCard({ index, options, remark, day, today }: WayCardProps) {
  const { colors } = useTheme();
  const { language, messages } = useText();
  const [first, ...others] = options;
  const pieces = useMemo(() => piecesOf(first), [first]);
  const delay = Math.min(index, 5) * 60;
  const about = isEstimated(first) ? '~' : '';
  const firstDay = dayOf(first.departure, day);
  const write = (second: number) =>
    formatTime(second, day, today, messages, firstDay);
  const departure = formatTime(first.departure, day, today, messages, day);
  const next = others
    .slice(0, NEXT_TIMES)
    .map(option => write(option.departure));
  const duration = formatDuration(durationOf(first), messages);
  const details = [
    messages.transfers(first.transfers),
    first.walkMeters > 0 &&
      messages.walking(formatDistance(first.walkMeters, language)),
  ].filter(Boolean);
  const lines = pieces.flatMap(piece =>
    piece.kind === 'ride' ? [piece.ride.line.number] : [],
  );
  const times = messages.between(`${about}${departure}`, write(first.arrival));

  return (
    <Animated.View entering={FadeInDown.duration(260).delay(delay)}>
      <Touch
        accessibilityLabel={[
          duration,
          remark,
          times.replace('~', ''),
          lines.join(', '),
          ...details,
        ]
          .filter(Boolean)
          .join('. ')}
        onPress={() => go({ name: 'trip', options, chosen: 0, day })}
        style={[styles.card, { borderColor: colors.line }]}
      >
        <View style={styles.figures}>
          <Text style={[type.figure, { color: colors.text }]}>{duration}</Text>
          <Text style={[type.time, { color: colors.text }]}>{times}</Text>
        </View>
        <Handrail pieces={pieces} delay={delay + 80} />
        <Text style={[type.body, { color: colors.text }]}>
          {details.join(', ')}
        </Text>
        {remark !== '' && (
          <Text style={[type.strong, { color: colors.structure }]}>
            {remark.charAt(0).toUpperCase() + remark.slice(1)}
          </Text>
        )}
        {next.length > 0 && (
          <Text style={[type.small, { color: colors.quiet }]}>
            {messages.then(next.join(', '))}
          </Text>
        )}
      </Touch>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  ends: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', marginHorizontal: -12 },
  fields: { flex: 1, borderRadius: 16, overflow: 'hidden' },
  division: { height: 1.5, marginHorizontal: 14 },
  end: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  endLabel: { minWidth: 34 },
  calculating: { gap: 14, paddingVertical: 20 },
  waitingRail: { height: 12, borderRadius: 6, backgroundColor: RAIL },
  noWay: { gap: 14 },
  notice: { borderRadius: 14, padding: 14, gap: 10 },
  card: {
    borderWidth: 1.5,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 6,
    overflow: 'hidden',
  },
  figures: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: 14,
  },
});
