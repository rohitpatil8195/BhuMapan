module.exports = {
  preset: '@react-native/jest-preset',
  transformIgnorePatterns: [
    'node_modules/(?!((@)?react-native|@react-navigation|@maplibre|react-native-screens|react-native-safe-area-context|react-native-gesture-handler)/)',
  ],
  moduleNameMapper: {
    '^@maplibre/maplibre-react-native$': '<rootDir>/__mocks__/maplibre-react-native.js',
  },
};
