import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import vitest from '@vitest/eslint-plugin';
import prettier from 'eslint-config-prettier';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['dist', 'coverage', 'docs'] },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Numbers print predictably; objects and nullish values are what this rule is for.
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        { allowNumber: true },
      ],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/strict-boolean-expressions': [
        'error',
        {
          allowString: false,
          allowNumber: false,
          allowNullableObject: true,
          allowNullableString: false,
          allowNullableNumber: false,
        },
      ],
    },
  },
  {
    // All decimal arithmetic goes through src/decimal.ts, which is native.
    files: ['src/**/*.ts', 'test/**/*.ts'],
    // ...except the differential tests that check it against bigdecimal.js.
    ignores: ['test/decimal-oracle.test.ts', 'src/allocate.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'bigdecimal.js',
              message:
                'bigdecimal.js is a dev-only test oracle; use src/decimal.ts.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['scripts/**/*.mjs', '*.config.*'],
    languageOptions: { globals: globals.node },
  },
  {
    // The examples have no tsconfig, so they get syntax-only linting.
    files: ['examples/**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['src/**/*.test.ts', 'test/**', 'scripts/**/*.test.mjs'],
    extends: [vitest.configs.recommended],
    rules: {
      // A skipped test should fail CI, not just warn.
      'vitest/no-disabled-tests': 'error',
      // Property tests assert through fast-check, which throws on a failing run.
      'vitest/expect-expect': [
        'error',
        { assertFunctionNames: ['expect', 'fc.assert'] },
      ],
    },
  },
  prettier,
  {
    // Prettier keeps blank lines but never adds them, so lint enforces these.
    plugins: { '@stylistic': stylistic },
    rules: {
      '@stylistic/lines-between-class-members': [
        'error',
        'always',
        { exceptAfterSingleLine: true },
      ],
    },
  }
);
