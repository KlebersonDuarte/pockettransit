import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeInDown,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import type {
  Moment,
  RideDetails,
  RideStep,
  StopPoint,
  TripOption,
  WalkStep,
} from '../core/answers';
import { secondsBetween } from '../core/clock';
import { favorites, isFavoriteTrip, toggleTrip } from '../favorites/favorites';
import { lastingSpot } from '../favorites/lasting';
import type { Course } from '../guide/course';
import { StartTrip } from '../guide/StartTrip';
import { ComingBuses } from '../live/ComingBuses';
import type { ComingBus } from '../live/useComing';
import type { Spot } from '../state/navigation';
import { chooseDeparture, go, goBack } from '../state/navigation';
import {
  dayOf,
  formatDistance,
  formatDuration,
  formatTime,
  marked,
  spoken,
} from '../text/format';
import {
  METAL,
  RAIL,
  RAIL_OUTLINE,
  RAIL_SHINE,
  type,
  useTheme,
} from '../theme/theme';
import { Chip } from '../ui/Chip';
import { Panel } from '../ui/Panel';
import { showToast } from '../ui/toast';
import { IconButton, TextButton, Touch } from '../ui/Touch';
import { useText } from '../ui/useText';
import {
  durationOf,
  estimatedEnds,
  isEstimated,
  isRide,
  piecesOf,
} from './journeys';
import { LinePlate } from './LinePlate';
import { NameText } from '../ui/NameText';

const WRONG_CLOCK_SECONDS = 120;

type Live = {
  /** For each ride. */
  coming: ComingBus[][];
  looked: string | null;
  onLook: (bus: ComingBus, stop: StopPoint) => void;
};

type Props = Live & {
  clockAhead: number;
  options: TripOption[];
  chosen: number;
  day: string;
  from: Spot;
  to: Spot;
  now: Moment;
  rides: RideDetails[] | null;
  course: Course | null;
};

export function TripPanel(props: Props) {
  const { options, chosen, day, from, to, now, rides, course } = props;
  const { coming, clockAhead } = props;
  const { colors } = useTheme();
  const { messages } = useText();
  const option = options[chosen];
  const firstDay = dayOf(option.departure, day);
  const write = (second: number) =>
    formatTime(second, day, now.day, messages, firstDay);
  const departure = formatTime(option.departure, day, now.day, messages);
  const elapsed = secondsBetween({ day, second: 0 }, now);
  const firstRide = option.steps.find(isRide);
  const hasLeft = (firstRide ?? option).departure < elapsed;
  const about = estimatedEnds(option);
  const arrival = write(option.arrival);
  const duration = formatDuration(durationOf(option), messages);
  const hasEstimates =
    isEstimated(option) ||
    rides?.some(ride => ride.stops.some(stop => stop.isEstimated));
  const ink = { color: colors.text };

  return (
    <Panel
      header={
        <View style={styles.header}>
          <IconButton icon="back" label={messages.back} onPress={goBack} />
          <View
            style={styles.figures}
            accessible
            accessibilityLabel={`${duration}. ${messages.between(
              spoken(departure, about.departure, messages),
              spoken(arrival, about.arrival, messages),
            )}`}
          >
            <Text style={[type.figure, ink]}>{duration}</Text>
            <Text style={[type.time, ink]}>
              {messages.between(
                marked(departure, about.departure),
                marked(arrival, about.arrival),
              )}
            </Text>
          </View>
          <SaveTrip from={from} to={to} />
        </View>
      }
      footer={
        elapsed < option.arrival && (
          <StartTrip option={option} day={day} now={now} course={course} />
        )
      }
    >
      {options.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.departures}
          contentContainerStyle={styles.departureList}
        >
          {options.map((other, index) => (
            <Chip
              key={other.departure}
              label={marked(
                write(other.departure),
                estimatedEnds(other).departure,
              )}
              spokenLabel={spoken(
                write(other.departure),
                estimatedEnds(other).departure,
                messages,
              )}
              isOn={index === chosen}
              onPress={() => chooseDeparture(index)}
            />
          ))}
        </ScrollView>
      )}
      {hasLeft && (
        <Text accessibilityRole="alert" style={[type.strong, ink]}>
          {messages.leftAlready}
        </Text>
      )}
      {Math.abs(clockAhead) > WRONG_CLOCK_SECONDS && (
        <Text accessibilityRole="alert" style={[type.strong, ink]}>
          {messages.wrongClock(
            formatDuration(Math.abs(clockAhead), messages),
            clockAhead > 0,
          )}
        </Text>
      )}
      <Steps
        key={chosen}
        option={option}
        to={to}
        rides={rides}
        write={write}
        live={props}
      />
      {hasEstimates && (
        <Text style={[type.small, { color: colors.quiet }]}>
          {messages.estimatedTimes}
        </Text>
      )}
      {coming.some(buses => buses.length > 0) && (
        <Text style={[type.small, { color: colors.quiet }]}>
          {messages.liveNote}
        </Text>
      )}
    </Panel>
  );
}

function SaveTrip({ from, to }: { from: Spot; to: Spot }) {
  const { messages } = useText();
  const saved = favorites.use();
  const [ends, setEnds] = useState({ from, to });
  useEffect(() => {
    let isCurrent = true;
    Promise.all([lastingSpot(from, messages), lastingSpot(to, messages)]).then(
      ([start, end]) => isCurrent && setEnds({ from: start, to: end }),
    );
    return () => {
      isCurrent = false;
    };
  }, [from, to, messages]);
  const isSaved = isFavoriteTrip(saved, ends);
  return (
    <IconButton
      icon="star"
      isOn={isSaved}
      label={isSaved ? messages.forgetTrip : messages.saveTrip}
      onPress={() => {
        if (!toggleTrip(ends)) showToast(messages.favoritesFull);
      }}
    />
  );
}

type StepsProps = {
  option: TripOption;
  to: Spot;
  rides: RideDetails[] | null;
  write: (second: number) => string;
  live: Live;
};

function Steps({ option, to, rides, write, live }: StepsProps) {
  const waits = useMemo(() => {
    const before: number[] = [];
    let wait = 0;
    for (const piece of piecesOf(option)) {
      if (piece.kind === 'wait') wait = piece.seconds;
      else {
        before.push(wait);
        wait = 0;
      }
    }
    return before;
  }, [option]);
  const order = option.steps.map(
    (_, index) => option.steps.slice(0, index).filter(isRide).length,
  );
  return (
    <View>
      {option.steps.map((step, index) => (
        <Animated.View
          key={index}
          entering={FadeInDown.duration(240).delay(index * 70)}
        >
          {isRide(step) ? (
            <Ride
              ride={step}
              wait={waits[index]}
              details={rides?.[order[index]] ?? null}
              write={write}
              buses={live.coming[order[index]] ?? []}
              looked={live.looked}
              onLook={bus => live.onLook(bus, step.from)}
            />
          ) : (
            <Walk walk={step} to={to} />
          )}
        </Animated.View>
      ))}
    </View>
  );
}

function Walk({ walk, to }: { walk: WalkStep; to: Spot }) {
  const { colors } = useTheme();
  const { language, messages } = useText();
  return (
    <View style={styles.step}>
      <View style={styles.side}>
        <HangingStraps />
      </View>
      <View style={styles.walk} accessible>
        <NameText style={[type.strong, { color: colors.text }]}>
          {messages.walkTo(walk.to?.name ?? to.name)}
        </NameText>
        <Text style={[type.body, { color: colors.quiet }]}>
          {messages.walkDetail(
            formatDuration(walk.seconds, messages),
            formatDistance(walk.meters, language),
          )}
        </Text>
      </View>
    </View>
  );
}

function HangingStraps() {
  const { colors } = useTheme();
  return (
    <View
      style={styles.straps}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.strapWire, { backgroundColor: colors.structure }]} />
      <Strap />
    </View>
  );
}

function Strap() {
  const { colors } = useTheme();
  const angle = useSharedValue(0);
  useEffect(() => {
    angle.value = withDelay(
      250,
      withSequence(
        withTiming(18, { duration: 170 }),
        withSpring(0, { mass: 1, damping: 3.2, stiffness: 70 }),
      ),
    );
  }, [angle]);
  const swinging = useAnimatedStyle(() => ({
    transform: [{ rotate: `${angle.value}deg` }],
  }));
  return (
    <Animated.View testID="strap" style={[styles.strap, swinging]}>
      <View style={[styles.band, { backgroundColor: colors.structure }]} />
      <View style={[styles.grip, { borderColor: colors.structure }]} />
    </Animated.View>
  );
}

type RideProps = {
  ride: RideStep;
  wait: number;
  details: RideDetails | null;
  write: (second: number) => string;
  buses: ComingBus[];
  looked: string | null;
  onLook: (bus: ComingBus) => void;
};

function Ride(props: RideProps) {
  const { ride, wait, details, write, buses, looked, onLook } = props;
  const { colors } = useTheme();
  const { messages } = useText();
  const [isOpen, setIsOpen] = useState(false);
  const between = details?.stops.slice(1, -1) ?? [];
  const boarded = details?.stops[0].seconds ?? 0;
  const ink = { color: colors.text };
  return (
    <>
      {wait >= 60 && (
        <View style={styles.step}>
          <View style={styles.side} />
          <Text style={[type.body, styles.wait, { color: colors.quiet }]}>
            {messages.wait(formatDuration(wait, messages))}
          </Text>
        </View>
      )}
      <Animated.View
        layout={LinearTransition.duration(220)}
        style={styles.step}
      >
        <View style={styles.side}>
          <View style={styles.tube}>
            <View style={styles.shine} />
          </View>
          <View style={[styles.joint, styles.top]} />
          <View style={[styles.joint, styles.end]} />
        </View>
        <View style={styles.ride}>
          <StopLine
            name={ride.from.name}
            stop={ride.from.stop}
            time={write(ride.departure)}
            isEstimated={ride.isDepartureEstimated}
          />
          <View style={styles.line} accessible>
            <LinePlate line={ride.line} />
            <NameText style={[type.body, styles.grow, ink]}>
              {messages.towards(ride.headsign || ride.line.name)}
            </NameText>
          </View>
          <ComingBuses buses={buses} looked={looked} onLook={onLook} />
          {between.length > 0 && (
            <View style={styles.between}>
              <TextButton
                icon="more"
                label={messages.stopsBetween(between.length)}
                onPress={() => setIsOpen(!isOpen)}
              />
            </View>
          )}
          {isOpen &&
            between.map((stop, index) => (
              <Animated.View
                key={`${index}-${stop.stop}`}
                entering={FadeInDown.duration(160).delay(
                  Math.min(index, 10) * 15,
                )}
                style={styles.passed}
              >
                <NameText style={[type.small, styles.grow, ink]}>
                  {stop.name}
                </NameText>
                <Text
                  accessibilityLabel={spoken(
                    write(ride.departure + stop.seconds - boarded),
                    stop.isEstimated,
                    messages,
                  )}
                  style={[type.small, { color: colors.quiet }]}
                >
                  {marked(
                    write(ride.departure + stop.seconds - boarded),
                    stop.isEstimated,
                  )}
                </Text>
              </Animated.View>
            ))}
          <Text style={[type.small, { color: colors.quiet }]}>
            {messages.getOff}
          </Text>
          <StopLine
            name={ride.to.name}
            stop={ride.to.stop}
            time={write(ride.arrival)}
            isEstimated={ride.isArrivalEstimated}
          />
        </View>
      </Animated.View>
    </>
  );
}

type StopLineProps = {
  name: string;
  stop: number;
  time: string;
  isEstimated: boolean;
};

function StopLine({ name, stop, time, isEstimated: isAbout }: StopLineProps) {
  const { colors } = useTheme();
  const { messages } = useText();
  return (
    <Touch
      accessibilityLabel={`${name}, ${spoken(time, isAbout, messages)}`}
      onPress={() => go({ name: 'stop', stop })}
      style={styles.stopLine}
    >
      <NameText style={[type.strong, styles.grow, { color: colors.text }]}>
        {name}
      </NameText>
      <Text style={[type.time, { color: colors.text }]}>
        {marked(time, isAbout)}
      </Text>
    </Touch>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', marginHorizontal: -12 },
  figures: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: 12,
    paddingHorizontal: 6,
  },
  departures: { flexGrow: 0, marginHorizontal: -20 },
  departureList: { gap: 8, paddingHorizontal: 20 },
  step: { flexDirection: 'row', gap: 14 },
  side: { width: 34, alignItems: 'center' },
  straps: { alignItems: 'center', paddingVertical: 8, width: 34 },
  strapWire: { position: 'absolute', top: 8, width: 34, height: 3 },
  strap: {
    position: 'absolute',
    top: 10,
    alignItems: 'center',
    transformOrigin: 'top',
  },
  band: { width: 5, height: 16 },
  grip: {
    width: 20,
    height: 18,
    marginTop: -2,
    borderWidth: 4,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
  },
  walk: { flex: 1, minHeight: 60, paddingVertical: 6, paddingBottom: 14 },
  wait: { flex: 1, paddingBottom: 8 },
  tube: {
    position: 'absolute',
    top: 14,
    bottom: 14,
    width: 17,
    borderWidth: 3,
    borderColor: RAIL_OUTLINE,
    backgroundColor: RAIL,
  },
  shine: {
    width: 3,
    flex: 1,
    marginLeft: 2,
    backgroundColor: RAIL_SHINE,
  },
  joint: {
    position: 'absolute',
    width: 28,
    height: 14,
    borderRadius: 4,
    borderWidth: 3,
    borderColor: RAIL_OUTLINE,
    backgroundColor: METAL,
  },
  top: { top: 14 },
  end: { bottom: 14 },
  ride: { flex: 1, gap: 6, paddingBottom: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: { alignSelf: 'flex-start' },
  passed: { flexDirection: 'row', gap: 12, paddingVertical: 3 },
  stopLine: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 8,
    overflow: 'hidden',
  },
});
