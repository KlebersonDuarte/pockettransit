import type { CameraRef, MapRef } from '@maplibre/maplibre-react-native';
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
} from '@maplibre/maplibre-react-native';
import type { Ref } from 'react';
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  FadeOut,
  useReducedMotion,
  ZoomIn,
} from 'react-native-reanimated';
import type { Point } from '../core/answers';
import type { City } from '../core/transitCore';
import {
  METAL,
  RAIL,
  RAIL_OUTLINE,
  RAIL_SHINE,
  useTheme,
} from '../theme/theme';
import { LinePlate } from '../trip/LinePlate';
import { Icon } from '../ui/Icon';
import { useText } from '../ui/useText';
import { LiveBus } from './LiveBus';
import { cityMapStyle } from './cityMapStyle';
import type { Scene } from './scene';
import type { Bounds, Position } from './shape';
import { boundsOf, linesOf, partOf, pointsOf } from './shape';
import { useDrawing } from './useDrawing';

const STOPS_ZOOM = 14.3;
const FOCUS_ZOOM = 16;
const START_ZOOM = 14.8;
const NOTHING: Position[] = [];

export type Covered = { top: number; right: number; bottom: number };
export type CityMapRef = { middle: () => Promise<Point | null> };

type Props = {
  ref?: Ref<CityMapRef>;
  city: City;
  scene: Scene;
  covered: Covered;
  onStop: (stop: number) => void;
  onMove: () => void;
  onFail: () => void;
};

// Outlives the map, because Android creates it again when the text size changes.
type MapView = { city: string; center: Position; zoom: number };
let lastView: MapView | null = null;
let viewBeforeScene: MapView | null = null;

const viewIn = (city: string, view: MapView | null) =>
  view?.city === city ? { center: view.center, zoom: view.zoom } : null;

export function CityMap(props: Props) {
  const { ref, city, scene, covered, onStop, onMove, onFail } = props;
  const { scheme, colors } = useTheme();
  const { language, messages } = useText();
  const reducedMotion = useReducedMotion();
  const camera = useRef<CameraRef>(null);
  const map = useRef<MapRef>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [isLoaded, setIsLoaded] = useState(false);
  const { area, city: cityName } = city.manifest;

  const mapStyle = useMemo(
    () => cityMapStyle(city.mapPath, scheme, language),
    [city.mapPath, scheme, language],
  );
  const { from, to, shape, bus, live, look, focus } = scene;
  const plates = (shape?.plates ?? []).filter(
    plate => !live.some(mark => mark.line === plate.number),
  );
  const part = useDrawing(shape);
  const tubes = useMemo(
    () => linesOf(partOf(shape?.tubes ?? [], part)),
    [shape, part],
  );
  const walks = useMemo(() => linesOf(shape?.walks ?? []), [shape]);
  const stops = useMemo(() => pointsOf(shape?.stops ?? NOTHING), [shape]);
  const joints = useMemo(() => pointsOf(shape?.joints ?? NOTHING), [shape]);

  useImperativeHandle(ref, () => ({
    async middle() {
      const found = await map.current?.unproject([
        (size.width - covered.right) / 2,
        (covered.top + size.height - covered.bottom) / 2,
      ]);
      return found ? { lon: found[0], lat: found[1] } : null;
    },
  }));

  const target = useMemo<Bounds | null>(() => {
    const points = look ?? [from, to].filter(end => end !== null);
    const positions = [
      ...points.map(({ lon, lat }): Position => [lon, lat]),
      ...((!look && shape?.tubes.flat()) || []),
    ];
    return positions.length > 1 ? boundsOf(positions) : null;
  }, [from, to, shape, look]);

  const { top, right, bottom } = covered;
  const duration = reducedMotion ? 0 : 700;
  useEffect(() => {
    if (!isLoaded || !size.width) return;
    const padding = {
      top: top + 44,
      right: right + 44,
      bottom: bottom + 44,
      left: 44,
    };
    if (target || focus) viewBeforeScene ??= lastView;
    if (target) {
      camera.current?.fitBounds(target, { padding, duration, easing: 'ease' });
    } else if (focus) {
      camera.current?.easeTo({
        center: [focus.lon, focus.lat],
        zoom: FOCUS_ZOOM,
        padding: { top, right, bottom, left: 0 },
        duration,
      });
    } else if (viewIn(cityName, viewBeforeScene)) {
      camera.current?.easeTo({
        ...viewIn(cityName, viewBeforeScene)!,
        padding: { top: 0, right: 0, bottom: 0, left: 0 },
        duration,
      });
      viewBeforeScene = null;
    }
  }, [
    target,
    focus,
    top,
    right,
    bottom,
    isLoaded,
    size.width,
    duration,
    cityName,
  ]);

  const outline = scheme === 'dark' ? '#1B071D' : RAIL_OUTLINE;

  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={event => setSize(event.nativeEvent.layout)}
      accessible
      accessibilityLabel={messages.mapLabel}
    >
      <Map
        ref={map}
        testID="map"
        importantForAccessibility="no-hide-descendants"
        style={styles.fill}
        mapStyle={mapStyle}
        attribution={false}
        logo={false}
        compass={false}
        touchPitch={false}
        touchRotate={false}
        onDidFinishLoadingMap={() => setIsLoaded(true)}
        onDidFailLoadingMap={onFail}
        onRegionDidChange={event => {
          const { center, zoom } = event.nativeEvent;
          lastView = {
            city: cityName,
            center: [center[0], center[1]],
            zoom,
          };
          onMove();
        }}
      >
        <Camera
          ref={camera}
          initialViewState={
            viewIn(cityName, lastView) ?? {
              center: [
                (area.west + area.east) / 2,
                (area.south + area.north) / 2,
              ],
              zoom: START_ZOOM,
            }
          }
          minZoom={10}
          maxZoom={18}
          maxBounds={[
            area.west - 0.05,
            area.south - 0.15,
            area.east + 0.05,
            area.north + 0.05,
          ]}
        />
        <GeoJSONSource
          id="stops"
          testID="stops"
          data={`file://${city.stopsPath}`}
          onPress={event => {
            const stop = event.nativeEvent.features[0]?.properties?.stop;
            if (typeof stop === 'number') onStop(stop);
          }}
        >
          <Layer
            id="stops-circle"
            type="circle"
            minzoom={STOPS_ZOOM}
            layout={{ visibility: shape ? 'none' : 'visible' }}
            paint={{
              'circle-radius': [
                'interpolate',
                ['linear'],
                ['zoom'],
                STOPS_ZOOM,
                3.5,
                17,
                9,
              ],
              'circle-color': colors.structure,
              'circle-stroke-color': colors.sheet,
              'circle-stroke-width': 2,
            }}
          />
        </GeoJSONSource>
        <GeoJSONSource id="walks" data={walks}>
          <Layer
            id="walks-halo"
            type="line"
            layout={{ 'line-cap': 'round' }}
            paint={{ 'line-color': colors.sheet, 'line-width': 11 }}
          />
          <Layer
            id="walks-straps"
            type="line"
            layout={{ 'line-cap': 'round' }}
            paint={{
              'line-color': colors.structure,
              'line-width': 6,
              'line-dasharray': [0, 1.9],
            }}
          />
        </GeoJSONSource>
        <GeoJSONSource id="tubes" data={tubes}>
          <Layer
            id="tubes-outline"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': outline, 'line-width': 12 }}
          />
          <Layer
            id="tubes-body"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': RAIL, 'line-width': 7.5 }}
          />
          <Layer
            id="tubes-shine"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': RAIL_SHINE, 'line-width': 1.8 }}
          />
        </GeoJSONSource>
        <GeoJSONSource id="passed" data={stops}>
          <Layer
            id="passed-circle"
            type="circle"
            minzoom={13}
            paint={{
              'circle-radius': 2.6,
              'circle-color': '#FFFFFF',
              'circle-stroke-color': outline,
              'circle-stroke-width': 1.4,
            }}
          />
        </GeoJSONSource>
        <GeoJSONSource id="joints" data={joints}>
          <Layer
            id="joints-circle"
            type="circle"
            paint={{
              'circle-radius': 6.5,
              'circle-color': METAL,
              'circle-stroke-color': outline,
              'circle-stroke-width': 3,
            }}
          />
        </GeoJSONSource>
        {plates.map((plate, index) => (
          <Marker
            key={`${index}-${plate.number}-${plate.at}`}
            id={`plate-${index}`}
            lngLat={plate.at}
            anchor={plate.isRaised ? 'bottom' : 'center'}
            offset={plate.isRaised ? [0, -16] : [0, 0]}
          >
            <View testID="line-sign">
              <LinePlate
                line={{ number: plate.number, name: '', color: plate.color }}
              />
            </View>
          </Marker>
        ))}
        {from && (
          <Marker
            key={`from-${from.lat}-${from.lon}`}
            id="from"
            lngLat={[from.lon, from.lat]}
          >
            <View style={styles.from} />
          </Marker>
        )}
        {live.map(mark => (
          <LiveBus key={mark.vehicle} mark={mark} />
        ))}
        {bus && (
          <Marker id="bus" lngLat={[bus.lon, bus.lat]}>
            <View testID="bus" style={styles.bus}>
              <Icon name="bus" color={RAIL_OUTLINE} size={24} />
            </View>
          </Marker>
        )}
        {(to ?? focus) && (
          <Destination key={keyOf(to ?? focus)} at={(to ?? focus)!} />
        )}
      </Map>
      {!isLoaded && (
        <Animated.View
          pointerEvents="none"
          exiting={FadeOut.duration(260)}
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: colors.background },
          ]}
        />
      )}
    </View>
  );
}

const keyOf = (point: Point | null) => `to-${point?.lat}-${point?.lon}`;

function Destination({ at }: { at: Point }) {
  const { colors } = useTheme();
  return (
    <Marker id="to" lngLat={[at.lon, at.lat]}>
      <Animated.View
        entering={ZoomIn.springify().damping(12)}
        style={[
          styles.to,
          { backgroundColor: colors.stop, borderColor: colors.sheet },
        ]}
      >
        <View style={[styles.toDot, { backgroundColor: colors.onStop }]} />
      </Animated.View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bus: {
    padding: 5,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: RAIL_OUTLINE,
    backgroundColor: RAIL,
  },
  from: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 4,
    borderColor: RAIL_OUTLINE,
    backgroundColor: RAIL,
  },
  to: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toDot: { width: 9, height: 9, borderRadius: 5 },
});
