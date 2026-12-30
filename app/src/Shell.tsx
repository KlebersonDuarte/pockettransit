import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  BackHandler,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AboutScreen } from './about/AboutScreen';
import { CitiesScreen } from './city/CitiesScreen';
import { repairCity } from './city/cities';
import { checkUpdate } from './city/cityUpdate';
import type { Point, RideDetails, TripOption } from './core/answers';
import type { City } from './core/transitCore';
import { nearestStop, rideDetails } from './core/transitCore';
import { courseOf, pointOnPath } from './guide/course';
import { continueTrip, guide } from './guide/guideState';
import { LicenseScreen, LicensesScreen } from './licenses/LicensesScreen';
import { GuidePanel } from './guide/GuidePanel';
import { PreparePanel } from './guide/PreparePanel';
import type { CityMapRef } from './map/CityMap';
import { CityMap } from './map/CityMap';
import type { LiveMark, Scene } from './map/scene';
import { NO_SCENE } from './map/scene';
import { shapeOf } from './map/shape';
import type { Picked } from './search/PickPanel';
import { PickPanel } from './search/PickPanel';
import { SearchScreen } from './search/SearchScreen';
import { StartPanel } from './start/StartPanel';
import type { Screen } from './state/navigation';
import { currentScreen, go, goBack, navigation } from './state/navigation';
import { StopPanel, useDepartures } from './stop/StopPanel';
import { type, useTheme } from './theme/theme';
import { ridesOf } from './trip/journeys';
import { TimeScreen } from './trip/TimeScreen';
import { TripPanel } from './trip/TripPanel';
import { WaysPanel } from './trip/WaysPanel';
import type { ComingBus } from './live/useComing';
import { useComing } from './live/useComing';
import { Icon } from './ui/Icon';
import { IconButton, Touch } from './ui/Touch';
import { useLayout } from './ui/useLayout';
import { useNow } from './ui/useNow';
import { useText } from './ui/useText';

const COPYRIGHT = 'https://www.openstreetmap.org/copyright';
const COVERING: Screen['name'][] = [
  'search',
  'time',
  'about',
  'cities',
  'licenses',
  'license',
];

const isCovering = (screen: Screen) => COVERING.includes(screen.name);

export function Shell({ city }: { city: City }) {
  const { colors } = useTheme();
  const { messages } = useText();
  const insets = useSafeAreaInsets();
  const { isSideBySide, height } = useLayout();
  const now = useNow(city.timeZone);
  const state = navigation.use();
  const top = currentScreen(state);
  const base = [...state.screens].reverse().find(s => !isCovering(s))!;
  const isCovered = isCovering(top);
  const map = useRef<CityMapRef>(null);
  const [panel, setPanel] = useState({ width: 0, height: 0 });
  const [picked, setPicked] = useState<Picked | null>(null);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      goBack,
    );
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    continueTrip();
  }, []);
  useEffect(() => {
    checkUpdate();
    const subscription = AppState.addEventListener('change', phone => {
      if (phone === 'active') checkUpdate();
    });
    return () => subscription.remove();
  }, []);

  const stop = base.name === 'stop' ? base.stop : null;
  const { answer, failure } = useDepartures(stop, now);
  const planned =
    base.name === 'trip'
      ? { option: base.options[base.chosen], day: base.day }
      : base.name === 'prepare'
      ? base
      : null;
  const option = planned?.option ?? null;
  const day = planned?.day;
  const rides = useRides(option);
  const { from, to } = state;
  const { timeZone } = city;
  const course = useMemo(
    () =>
      option && rides && from && to && day
        ? courseOf({ option, details: rides, from, to, day, timeZone })
        : null,
    [option, rides, from, to, day, timeZone],
  );
  const running = guide.use();
  const shownCourse = base.name === 'guide' ? running?.course : course;
  const shape = useMemo(
    () =>
      shownCourse
        ? shapeOf(
            shownCourse.origin,
            shownCourse.rides,
            shownCourse.destination,
          )
        : null,
    [shownCourse],
  );
  const update = base.name === 'guide' ? running?.update : null;
  const bus = useMemo(
    () =>
      shownCourse && update?.stage === 'onBus'
        ? pointOnPath(shownCourse.rides[update.ride].path, update.ridden)
        : null,
    [shownCourse, update?.stage, update?.ride, update?.ridden],
  );

  const { coming, clockAhead } = useComing(
    city,
    base.name === 'trip' ? planned : null,
    now,
  );
  const [look, setLook] = useState<Look | null>(null);
  const isLooking =
    look !== null &&
    look.option === option &&
    coming.flat().some(({ vehicle }) => vehicle === look.vehicle);
  const looked = isLooking ? look : null;
  const live = useMemo(() => marksOf(coming), [coming]);

  const stopPoint = answer?.departures.stop;
  const scene = useMemo<Scene>(() => {
    if (stopPoint) return { ...NO_SCENE, focus: stopPoint };
    if (shownCourse) {
      const { origin, destination } = shownCourse;
      const ends = { from: origin, to: destination };
      const points = looked?.points ?? null;
      return { ...NO_SCENE, ...ends, shape, bus, live, look: points };
    }
    if (['ways', 'trip', 'prepare'].includes(base.name)) {
      return { ...NO_SCENE, from, to };
    }
    return NO_SCENE;
  }, [stopPoint, shownCourse, shape, bus, live, looked, from, to, base.name]);

  const covered = useMemo(
    () => ({
      top: insets.top,
      right: isSideBySide ? panel.width : 0,
      bottom: isSideBySide ? 0 : panel.height,
    }),
    [insets.top, isSideBySide, panel],
  );

  const isPicking = base.name === 'pick';
  const reading = useRef(0);
  const readMiddle = useCallback(async () => {
    const turn = ++reading.current;
    const point = await map.current?.middle();
    if (!point) return null;
    const near = await nearestStop(point).catch(() => null);
    if (turn === reading.current) setPicked({ point, near });
    return { point, near };
  }, []);
  useEffect(() => {
    if (isPicking) readMiddle();
  }, [isPicking, readMiddle, covered]);

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <View
        style={StyleSheet.absoluteFill}
        accessibilityElementsHidden={isCovered}
        importantForAccessibility={isCovered ? 'no-hide-descendants' : 'auto'}
      >
        <CityMap
          ref={map}
          city={city}
          scene={scene}
          covered={covered}
          onStop={number => {
            if (!isPicking) go({ name: 'stop', stop: number });
          }}
          onMove={() => {
            if (isPicking) readMiddle();
          }}
          onFail={() => repairCity(city.manifest.city)}
        />
        {isPicking && (
          <View pointerEvents="none" style={[styles.pinSpace, covered]}>
            <View style={styles.pin}>
              <Icon name="point" color={colors.stop} size={52} />
            </View>
          </View>
        )}
        <View
          pointerEvents="none"
          style={[
            styles.statusBar,
            { height: insets.top, backgroundColor: colors.background },
          ]}
        />
        {base.name === 'start' && (
          <View
            style={[
              styles.about,
              {
                top: insets.top + 12,
                left: insets.left + 14,
                right: covered.right + 14,
              },
            ]}
          >
            <IconButton
              isRaised
              icon="info"
              label={messages.about}
              onPress={() => go({ name: 'about' })}
            />
            <View style={styles.cityPlace}>
              <Touch
                accessibilityLabel={messages.cityNow(city.manifest.name)}
                onPress={() => go({ name: 'cities' })}
                style={[
                  styles.city,
                  { backgroundColor: colors.sheet, borderColor: colors.line },
                ]}
              >
                <Text
                  style={[
                    type.strong,
                    styles.cityName,
                    { color: colors.structure },
                  ]}
                >
                  {city.manifest.name}
                </Text>
                <Icon name="more" color={colors.structure} size={20} />
              </Touch>
            </View>
          </View>
        )}
        <View
          onLayout={event => {
            const { width, height: tall } = event.nativeEvent.layout;
            setPanel({ width, height: tall });
          }}
          style={
            isSideBySide
              ? styles.side
              : [styles.bottom, { maxHeight: height * 0.64 }]
          }
        >
          <Pressable
            accessibilityRole="link"
            hitSlop={16}
            onPress={() => Linking.openURL(COPYRIGHT).catch(() => undefined)}
            style={[
              styles.credit,
              isSideBySide
                ? [styles.creditBeside, { bottom: insets.bottom + 8 }]
                : [styles.creditAbove, { left: insets.left + 8 }],
              { backgroundColor: colors.sheet },
            ]}
          >
            <Text
              maxFontSizeMultiplier={1.3}
              style={[type.credit, { color: colors.text }]}
            >
              © OpenStreetMap
            </Text>
          </Pressable>
          {base.name === 'start' && <StartPanel />}
          {base.name === 'pick' && (
            <PickPanel field={base.field} picked={picked} onRead={readMiddle} />
          )}
          {base.name === 'ways' && <WaysPanel city={city} now={now} />}
          {base.name === 'trip' && from && to && (
            <TripPanel
              {...base}
              from={from}
              to={to}
              now={now}
              rides={rides}
              course={course}
              coming={coming}
              clockAhead={clockAhead}
              looked={looked?.vehicle ?? null}
              onLook={(seen, boarding) =>
                setLook(
                  seen.vehicle === looked?.vehicle
                    ? null
                    : {
                        option,
                        vehicle: seen.vehicle,
                        points: [seen, boarding],
                      },
                )
              }
            />
          )}
          {base.name === 'prepare' && <PreparePanel course={course} />}
          {base.name === 'guide' && <GuidePanel now={now} />}
          {base.name === 'stop' && (
            <StopPanel
              answer={answer}
              failure={failure}
              now={now}
              lastDay={city.manifest.lastDay}
            />
          )}
        </View>
      </View>
      {top.name === 'search' && (
        <SearchScreen key={top.field} field={top.field} />
      )}
      {top.name === 'time' && <TimeScreen now={now} />}
      {top.name === 'about' && <AboutScreen city={city} />}
      {top.name === 'cities' && <CitiesScreen />}
      {top.name === 'licenses' && <LicensesScreen />}
      {top.name === 'license' && <LicenseScreen index={top.index} />}
    </View>
  );
}

type Look = { option: TripOption | null; vehicle: string; points: Point[] };

function marksOf(coming: ComingBus[][]): LiveMark[] {
  const marks = new Map(
    coming
      .flat()
      .map(({ vehicle, lat, lon, at, line }) => [
        vehicle,
        { vehicle, lat, lon, at, line: line.number },
      ]),
  );
  return [...marks.values()];
}

function useRides(option: TripOption | null): RideDetails[] | null {
  const [found, setFound] = useState<{
    option: TripOption;
    rides: RideDetails[];
  } | null>(null);
  useEffect(() => {
    if (!option) return;
    let isCurrent = true;
    Promise.all(ridesOf(option).map(rideDetails)).then(
      rides => isCurrent && setFound({ option, rides }),
      () => undefined,
    );
    return () => {
      isCurrent = false;
    };
  }, [option]);
  return found && found.option === option ? found.rides : null;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  statusBar: { position: 'absolute', top: 0, left: 0, right: 0, opacity: 0.86 },
  about: { position: 'absolute', flexDirection: 'row', gap: 10 },
  cityPlace: { flexShrink: 1 },
  city: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 18,
    paddingRight: 14,
    paddingVertical: 8,
    borderRadius: 24,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  cityName: { flexShrink: 1 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  side: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '46%' },
  credit: {
    position: 'absolute',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  creditBeside: { right: '100%', marginRight: 8 },
  creditAbove: { bottom: '100%', marginBottom: 8 },
  pinSpace: {
    position: 'absolute',
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pin: { height: 92, justifyContent: 'flex-start' },
});
