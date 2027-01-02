/** Unit tests for pure logic (no React Native runtime); the site itself is tested by Playwright in tests/e2e. */
// The phone of the tests: the prayer times are also worked out for places on another clock
process.env.TZ ||= 'Europe/Istanbul';

module.exports = {
    testEnvironment: 'node',
    roots: ['<rootDir>/tests/unit'],
    transform: { '^.+\\.[jt]sx?$': 'babel-jest' },
    moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/src/$1',
        '^react-native-svg$': '<rootDir>/tests/unit/stubs/reactNativeSvg.js',
        '^expo$': '<rootDir>/tests/unit/stubs/expo.js',
        '^expo/virtual/env$': '<rootDir>/tests/unit/stubs/expoEnv.js',
    },
};
