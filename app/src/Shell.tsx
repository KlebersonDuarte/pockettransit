import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AboutScreen } from './about/AboutScreen';
import { checkCity } from './city/cityState';
import type { RideDetails, TripOption } from './core/answers';
import type { City } from './core/transitCore';
import { nearestStop, rideDetails } from './core/transitCore';
import type { CityMapRef } from './map/CityMap';
import { CityMap } from './map/CityMap';
import type { Scene } from './map/scene';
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
import { Icon } from './ui/Icon';
import { IconButton } from './ui/Touch';
import { useLayout } from './ui/useLayout';
import { useNow } from './ui/useNow';
import { useText } from './ui/useText';

const COPYRIGHT = 'https://www.openstreetmap.org/copyright';
const COVERING: Screen['name'][] = ['search', 'time', 'about'];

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

  const stop = base.name === 'stop' ? base.stop : null;
  const { answer, failure } = useDepartures(stop, now);
  const option = base.name === 'trip' ? base.options[base.chosen] : null;
  const rides = useRides(option);
  const { from, to } = state;

  const stopPoint = answer?.departures.stop;
  const scene = useMemo<Scene>(() => {
    if (stopPoint) return { ...NO_SCENE, focus: stopPoint };
    if (option && rides && from && to) {
      return {
        ...NO_SCENE,
        from,
        to,
        shape: shapeOf(option, rides, from, to),
      };
    }
    if (base.name === 'ways' || base.name === 'trip') {
      return { ...NO_SCENE, from, to };
    }
    return NO_SCENE;
  }, [stopPoint, option, rides, from, to, base.name]);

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
    if (!point) return;
    const near = await nearestStop(point).catch(() => null);
    if (turn === reading.current) setPicked({ point, near });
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
          onFail={() => checkCity('damaged')}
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
              { top: insets.top + 12, left: insets.left + 14 },
            ]}
          >
            <IconButton
              isRaised
              icon="info"
              label={messages.about}
              onPress={() => go({ name: 'about' })}
            />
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
            <Text style={[type.credit, { color: colors.text }]}>
              © OpenStreetMap
            </Text>
          </Pressable>
          {base.name === 'start' && <StartPanel />}
          {base.name === 'pick' && (
            <PickPanel field={base.field} picked={picked} />
          )}
          {base.name === 'ways' && <WaysPanel city={city} now={now} />}
          {base.name === 'trip' && from && to && (
            <TripPanel {...base} from={from} to={to} now={now} rides={rides} />
          )}
          {base.name === 'stop' && (
            <StopPanel answer={answer} failure={failure} now={now} />
          )}
        </View>
      </View>
      {top.name === 'search' && (
        <SearchScreen key={top.field} field={top.field} />
      )}
      {top.name === 'time' && <TimeScreen now={now} />}
      {top.name === 'about' && <AboutScreen city={city} />}
    </View>
  );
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
  about: { position: 'absolute' },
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
