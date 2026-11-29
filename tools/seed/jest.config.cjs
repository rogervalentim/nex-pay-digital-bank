/** @type {import('jest').Config} */
module.exports = {
  displayName: '@nexpay/seed',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.test.json' }],
  },
  // O ponto de entrada só liga o Admin SDK real; a lógica está em run.ts.
  collectCoverageFrom: ['src/**/*.ts', '!src/**/__tests__/**', '!src/cli.ts'],
  coverageThreshold: {
    global: { branches: 90, functions: 95, lines: 95, statements: 95 },
  },
};
