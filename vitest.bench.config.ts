import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config.ts';

// `npm run bench`. Benchmarks load every module with Node's own import, not
// Vite's module runner, so library calls carry no extra indirection.
export default mergeConfig(
  base,
  defineConfig({
    test: {
      benchmark: { include: ['bench/**/*.bench.ts'] },
      reporters: ['verbose'],
      experimental: { viteModuleRunner: false },
    },
  })
);
