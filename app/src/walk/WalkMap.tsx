import type { CameraRef } from '@maplibre/maplibre-react-native';
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
} from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion, ZoomIn } from 'react-native-reanimated';
import type { Place } from '../core/transitCore';
import { cityMapStyle } from '../map/cityMapStyle';
import type { Language } from '../text/messages';
import { RAIL, RAIL_OUTLINE, useTheme } from '../theme/theme';
import { COVERED_AREA } from './places';

const FIT_PADDING = { top: 90, right: 56, bottom: 56, left: 56 };

type Props = {
  mapPath: string;
  language: Language;
  label: string;
  origin: Place;
  destination: Place;
  fitRequest: number;
  onChoose: (place: Place) => void;
  onFail: () => void;
};

function boundsOf(a: Place, b: Place): [number, number, number, number] {
  return [
    Math.min(a.lon, b.lon),
    Math.min(a.lat, b.lat),
    Math.max(a.lon, b.lon),
    Math.max(a.lat, b.lat),
  ];
}

export function WalkMap(props: Props) {
  const { mapPath, language, label, origin, destination, fitRequest } = props;
  const { scheme, colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const camera = useRef<CameraRef>(null);
  const latestDestination = useRef(destination);
  latestDestination.current = destination;

  const mapStyle = useMemo(
    () => cityMapStyle(mapPath, scheme, language),
    [mapPath, scheme, language],
  );
  const straps = useMemo<GeoJSON.Feature>(
    () => ({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: [
          [origin.lon, origin.lat],
          [destination.lon, destination.lat],
        ],
      },
    }),
    [origin, destination],
  );

  useEffect(() => {
    if (fitRequest === 0) return;
    camera.current?.fitBounds(boundsOf(origin, latestDestination.current), {
      padding: FIT_PADDING,
      duration: reducedMotion ? 0 : 700,
    });
  }, [fitRequest, origin, reducedMotion]);

  return (
    <View style={styles.fill} accessible accessibilityLabel={label}>
      <Map
        testID="map"
        style={styles.fill}
        mapStyle={mapStyle}
        attribution={false}
        logo={false}
        compass={false}
        touchPitch={false}
        touchRotate={false}
        onPress={event => {
          const [lon, lat] = event.nativeEvent.lngLat;
          props.onChoose({ lat, lon });
        }}
        onDidFailLoadingMap={props.onFail}
      >
        <Camera
          ref={camera}
          initialViewState={{
            bounds: boundsOf(origin, destination),
            padding: FIT_PADDING,
          }}
          minZoom={12.5}
          maxZoom={18}
          maxBounds={COVERED_AREA}
        />
        <GeoJSONSource id="walk" data={straps}>
          <Layer
            id="walk-outline"
            type="line"
            layout={{ 'line-cap': 'round' }}
            paint={{
              'line-color': colors.sheet,
              'line-width': 11,
              'line-opacity': 0.85,
            }}
          />
          <Layer
            id="walk-straps"
            type="line"
            layout={{ 'line-cap': 'round' }}
            paint={{
              'line-color': colors.structure,
              'line-width': 6,
              'line-dasharray': [0, 1.9],
            }}
          />
        </GeoJSONSource>
        <Marker id="origin" lngLat={[origin.lon, origin.lat]}>
          <View style={styles.origin} />
        </Marker>
        <Marker
          key={`${destination.lat},${destination.lon}`}
          id="destination"
          lngLat={[destination.lon, destination.lat]}
        >
          <Animated.View
            entering={ZoomIn.springify().damping(12)}
            style={[
              styles.destination,
              { backgroundColor: colors.stop, borderColor: colors.sheet },
            ]}
          >
            <View
              style={[
                styles.destinationDot,
                { backgroundColor: colors.onStop },
              ]}
            />
          </Animated.View>
        </Marker>
      </Map>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  origin: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 4,
    borderColor: RAIL_OUTLINE,
    backgroundColor: RAIL,
  },
  destination: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  destinationDot: { width: 9, height: 9, borderRadius: 5 },
});
