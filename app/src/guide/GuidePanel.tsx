import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import type { Moment } from '../core/answers';
import { clockTime } from '../core/clock';
import {
  currentTrip,
  failureOf,
  locate,
  tripReadiness,
} from '../core/transitCore';
import { goBack, planBetween } from '../state/navigation';
import { formatDistance, formatTime, spoken } from '../text/format';
import type { Messages } from '../text/messages';
import { type, useTheme } from '../theme/theme';
import type { IconName } from '../ui/Icon';
import { Icon } from '../ui/Icon';
import { Panel } from '../ui/Panel';
import { StopButton } from '../ui/StopButton';
import { showToast } from '../ui/toast';
import { IconButton, TextButton } from '../ui/Touch';
import { useText } from '../ui/useText';
import { BusSign } from './BusSign';
import type { Course, CourseRide } from './course';
import type { TripUpdate } from './guideState';
import { finishTrip, guide } from './guideState';
import { RideRail } from './RideRail';

export function GuidePanel({ now }: { now: Moment }) {
  const { language, messages } = useText();
  const state = guide.use();
  if (!state) return null;
  const { course, update, hasArrived } = state;

  if (hasArrived) {
    return (
      <Panel
        header={
          <BusSign title={messages.arrived} detail={course.destination.name} />
        }
        footer={<StopButton label={messages.done} onPress={finishTrip} />}
      />
    );
  }
  if (!update) return <StartingPanel />;

  const ride = course.rides[update.ride];
  const next = course.rides[update.ride + 1];
  const isLost = update.isOffPath || update.hasPassed;
  const isCalling = update.mustGetOff || update.hasPassed;
  return (
    <Panel
      header={
        <View style={styles.header}>
          <IconButton icon="back" label={messages.back} onPress={goBack} />
          <View style={styles.sign}>
            <BusSign {...signOf(course, update, messages)} isLit={isCalling} />
          </View>
        </View>
      }
      isCalling={isCalling}
      footer={isLost ? <PlanAgain course={course} /> : <EndTrip />}
    >
      {update.stage === 'onBus' && (
        <RideRail
          key={update.ride}
          ride={ride}
          ridden={update.ridden}
          nextStop={update.nextStop}
        />
      )}
      {update.isEstimated && (
        <Fact icon="here" text={messages.withoutGps} isAlert />
      )}
      {update.isOffPath && (
        <Fact
          icon="point"
          text={messages.getOffAt(ride.stops[ride.stops.length - 1].name)}
        />
      )}
      {update.stage === 'onBus' && update.stopsLeft > 0 && !isLost && (
        <Fact
          icon="bus"
          text={messages.nextStopIs(ride.stops[update.nextStop].name)}
        />
      )}
      {update.stage === 'toDestination' && update.metersLeft !== null && (
        <Fact
          icon="point"
          text={messages.stillAway(formatDistance(update.metersLeft, language))}
        />
      )}
      {next && (
        <Fact
          icon="swap"
          text={messages.thenTake(
            next.line,
            next.stops[0].name,
            departureOf(next, messages),
          )}
        />
      )}
      {isLost ? (
        <EndTrip />
      ) : (
        <Fact
          icon="clock"
          text={messages.expectedArrival(
            spoken(
              formatTime(update.arrival, course.day, now.day, messages),
              course.isArrivalEstimated,
              messages,
            ),
          )}
        />
      )}
    </Panel>
  );
}

/** Android refuses to follow a trip after the person takes the location away. */
function StartingPanel() {
  const { messages } = useText();
  const [isAllowed, setIsAllowed] = useState(() => tripReadiness().isAllowed);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      const { isAllowed: isNowAllowed } = tripReadiness();
      setIsAllowed(isNowAllowed);
      if (isNowAllowed) currentTrip().catch(() => null);
    });
    return () => subscription.remove();
  }, []);
  if (isAllowed) {
    return (
      <Panel
        header={<BusSign title={messages.startingTrip} />}
        footer={<EndTrip />}
      />
    );
  }
  return (
    <Panel
      header={
        <BusSign title={messages.tripStopped} detail={messages.allowLocation} />
      }
      footer={
        <StopButton
          label={messages.openSettings}
          onPress={() => Linking.openSettings()}
        />
      }
    >
      <EndTrip />
    </Panel>
  );
}

const departureOf = ({ stops: [first] }: CourseRide, messages: Messages) =>
  spoken(clockTime(first.second), first.isEstimated, messages);

function signOf(
  { rides, destination }: Course,
  update: TripUpdate,
  messages: Messages,
): { title: string; detail: string } {
  const { stage, stopsLeft, mustGetOff, isEstimated } = update;
  const { line, stops, headsign } = rides[update.ride];
  const last = stops[stops.length - 1].name;
  if (update.hasPassed)
    return { title: messages.passedStop, detail: messages.getOffSoon };
  if (mustGetOff) {
    return {
      title: stopsLeft > 0 ? messages.stopIsNear : messages.getOffNext,
      detail: isEstimated ? messages.checkOutside(last) : last,
    };
  }
  if (update.isOffPath)
    return { title: messages.offPath, detail: messages.offPathWhy };
  if (stage === 'toStop') {
    return {
      title: messages.takeLine(line, headsign),
      detail: messages.takeAt(
        stops[0].name,
        departureOf(rides[update.ride], messages),
      ),
    };
  }
  if (stage === 'onBus') {
    return {
      title: messages.stopsUntil(stopsLeft + 1),
      detail: messages.getOffAt(last),
    };
  }
  return {
    title: messages.walkTo(destination.name),
    detail: messages.lastWalk,
  };
}

type FactProps = { icon: IconName; text: string; isAlert?: boolean };

function Fact({ icon, text, isAlert = false }: FactProps) {
  const { colors } = useTheme();
  return (
    <Animated.View entering={FadeInDown.duration(220)} style={styles.fact}>
      <Icon name={icon} color={isAlert ? colors.stop : colors.structure} />
      <Text
        style={[
          isAlert ? type.strong : type.body,
          styles.grow,
          { color: colors.text },
        ]}
      >
        {text}
      </Text>
    </Animated.View>
  );
}

function EndTrip() {
  const { colors } = useTheme();
  const { messages } = useText();
  const [isAsking, setIsAsking] = useState(false);
  if (!isAsking) {
    return (
      <TextButton
        icon="close"
        label={messages.endTrip}
        onPress={() => setIsAsking(true)}
      />
    );
  }
  return (
    <Animated.View entering={FadeInDown.duration(180)} style={styles.asking}>
      <Text style={[type.strong, { color: colors.text }]}>
        {messages.confirmEnd}
      </Text>
      <View style={styles.answers}>
        <View style={styles.grow}>
          <TextButton
            label={messages.keepTrip}
            onPress={() => setIsAsking(false)}
          />
        </View>
        <View style={styles.grow}>
          <TextButton label={messages.endTrip} onPress={finishTrip} />
        </View>
      </View>
    </Animated.View>
  );
}

function PlanAgain({ course }: { course: Course }) {
  const { messages } = useText();
  const [isBusy, setIsBusy] = useState(false);
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  const plan = () => {
    if (isBusy) return;
    setIsBusy(true);
    locate().then(
      ({ lat, lon }) => {
        if (!isMounted.current || guide.get()?.course !== course) return;
        finishTrip();
        planBetween(
          { lat, lon, name: messages.myLocation, isHere: true },
          course.destination,
        );
      },
      error => {
        if (!isMounted.current) return;
        setIsBusy(false);
        showToast(messages.failures[failureOf(error)]);
      },
    );
  };
  return (
    <StopButton
      label={isBusy ? messages.locating : messages.planAgain}
      onPress={plan}
    />
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', marginLeft: -12 },
  sign: { flex: 1 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  asking: { gap: 10 },
  answers: { flexDirection: 'row', gap: 10 },
});
