import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

// `--mode dist` points imports of the package entry at the ESM build, and
// `--mode dist-cjs` at the CommonJS build, so a broken build fails the tests
// that use only the public API.
const SOURCES = ['src', 'src/index.ts'].map((path) =>
  fileURLToPath(new URL(path, import.meta.url))
);

function useDist(build: string) {
  const target = fileURLToPath(new URL(build, import.meta.url));
  return {
    name: 'use-dist',
    enforce: 'pre' as const,
    resolveId(source: string, importer?: string) {
      if (importer === undefined) return null;
      // The docs test imports the entry by file URL.
      const path = source.startsWith('file:')
        ? fileURLToPath(source)
        : resolve(dirname(importer), source);
      return SOURCES.includes(path) ? target : null;
    },
  };
}

/** The suites that use only the public API; src/ and the vectors read internal modules. */
const PUBLIC = {
  include: ['test/**/*.test.ts'],
  exclude: [...configDefaults.exclude, 'test/decimal-vectors.test.ts'],
};

export default defineConfig(({ mode }) => ({
  plugins:
    mode === 'dist'
      ? [useDist('dist/index.js')]
      : mode === 'dist-cjs'
        ? [useDist('dist/index.cjs')]
        : [],
  test: {
    globals: true,
    // Timing tests repeat their work until it is measurable; slow runners need room.
    testTimeout: 30_000,
    ...(mode.startsWith('dist') ? PUBLIC : {}),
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
}));
