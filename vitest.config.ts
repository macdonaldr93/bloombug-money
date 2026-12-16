import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/currencies/**'],
      thresholds: { lines: 95, branches: 90, functions: 95, statements: 95 },
    },
  },
});
