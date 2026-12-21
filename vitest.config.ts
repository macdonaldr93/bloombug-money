import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    // Timing tests repeat their work until it is measurable; slow runners need room.
    testTimeout: 30_000,
    // Off by default so `npm test` stays fast; `npm run test:types` runs them.
    typecheck: { include: ['test/**/*.test-d.ts'] },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/currencies/**'],
      thresholds: {
        lines: 99.5,
        branches: 98.5,
        functions: 100,
        statements: 99.5,
      },
    },
  },
});
