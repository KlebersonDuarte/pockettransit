module.exports = {
  preset: '@react-native/jest-preset',
  resolver: 'react-native-reanimated/jest/resolver',
  setupFiles: ['./test/setup.tsx'],
  testMatch: ['**/*.test.{ts,tsx}'],
  clearMocks: true,
  testTimeout: 20000,
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native|@maplibre|@protomaps)/|react-native-)',
  ],
};
