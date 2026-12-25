jest.mock('react-native-reanimated', () =>
  require('react-native-reanimated/mock'),
);
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../src/native/NativeTransitCore', () => ({
  __esModule: true,
  default: {
    installedCities: jest.fn(),
    listCities: jest.fn(),
    openCity: jest.fn(),
    deleteCity: jest.fn(),
    offerCity: jest.fn(),
    downloadCity: jest.fn(),
    cancelDownload: jest.fn(),
    serverAddress: jest.fn(),
    ask: jest.fn(),
    locate: jest.fn(),
    readNote: jest.fn(),
    writeNote: jest.fn(),
    onDownloadProgress: jest.fn(),
    tripReadiness: jest.fn(),
    startTrip: jest.fn(),
    endTrip: jest.fn(),
    currentTrip: jest.fn(),
    onTripUpdate: jest.fn(),
  },
}));
jest.mock('@maplibre/maplibre-react-native', () => {
  const { useImperativeHandle } = require('react');
  const { View } = require('react-native');
  const { middle } = require('./mapMiddle');
  return {
    Map: ({ ref, ...props }: { ref: unknown }) => {
      useImperativeHandle(ref, () => ({
        unproject: async () => middle.current,
      }));
      return <View {...props} />;
    },
    Marker: View,
    GeoJSONSource: View,
    Layer: () => null,
    Camera: () => null,
  };
});
