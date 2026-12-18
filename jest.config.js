module.exports = {
  preset: '@react-native/jest-preset',
  transformIgnorePatterns: [
    'node_modules/(?!((@)?react-native|@react-navigation|react-native-maps|react-native-screens|react-native-safe-area-context|react-native-gesture-handler)/)',
  ],
  moduleNameMapper: {
    '^@react-native-community/geolocation$': '<rootDir>/__mocks__/react-native-community-geolocation.js',
    '^react-native-maps$': '<rootDir>/__mocks__/react-native-maps.js',
    '^rbush$': '<rootDir>/__mocks__/rbush.js',
  },
};
