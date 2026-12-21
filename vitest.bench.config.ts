import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config.ts';

// Config for `npm run bench`. Modules load through Node's own import, not
// Vite's module runner, so library calls carry no extra indirection.
export default defineConfig((env) =>
  mergeConfig(base(env), {
    test: {
      benchmark: { include: ['bench/**/*.bench.ts'] },
      reporters: ['verbose'],
      experimental: { viteModuleRunner: false },
    },
  })
);
