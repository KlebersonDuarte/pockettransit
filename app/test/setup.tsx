jest.mock('react-native-reanimated', () =>
  require('react-native-reanimated/mock'),
);
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../src/native/NativeTransitCore', () => ({
  __esModule: true,
  default: { prepareBundledCity: jest.fn(), walkingEstimate: jest.fn() },
}));
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = require('react-native');
  return {
    Map: View,
    Marker: View,
    GeoJSONSource: View,
    Layer: () => null,
    Camera: () => null,
  };
});
