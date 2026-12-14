/**
 * Jest configuration for the harness's device-free checks under `__tests__/`.
 *
 * The suites import the harness, and through it the library, so they reuse the
 * library's fake JSI runtime and module mocks (see the library's jest.config.js).
 */
const lib = '<rootDir>/../../packages/react-native-executorch';

module.exports = {
  // The library's React Native, whose package still ships the Jest preset.
  preset: `${lib}/node_modules/react-native`,
  rootDir: '.',
  roots: ['<rootDir>/__tests__'],
  testMatch: ['**/*.test.ts'],
  setupFilesAfterEnv: [`${lib}/__tests__/support/setup.ts`],
  moduleNameMapper: {
    '^react-native-executorch$': `${lib}/src/index.ts`,
    '^react-native-blob-util$': `${lib}/__tests__/support/blobUtilMock.ts`,
    '^react-native-worklets$': `${lib}/__tests__/support/workletsMock.ts`,
  },
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|verbalis|expo|@expo)/)',
  ],
};
