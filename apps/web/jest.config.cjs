/**
 * ts-jest (em vez do SWC do next/jest): iça `jest.mock` mesmo com `jest`
 * importado de `@jest/globals`, mantendo o mesmo padrão do pacote shared.
 * @type {import('jest').Config}
 */
module.exports = {
  displayName: '@nexpay/web',
  testEnvironment: 'jsdom',
  // O build "browser" do Firebase é ESM puro; no Jest usamos o build CommonJS.
  testEnvironmentOptions: { customExportConditions: ['node', 'require', 'default'] },
  setupFilesAfterEnv: ['<rootDir>/src/test/setup.ts'],
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.test.{ts,tsx}'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.test.json' }],
  },
  // O pacote compartilhado é TypeScript puro e também precisa ser transformado.
  transformIgnorePatterns: ['/node_modules/(?!@nexpay/)'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '\\.css$': '<rootDir>/src/test/style-mock.ts',
  },
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/__tests__/**',
    '!src/test/**',
    '!src/app/layout.tsx',
    '!src/app/page.tsx',
  ],
  coverageThreshold: {
    global: { branches: 75, functions: 80, lines: 85, statements: 85 },
  },
};
