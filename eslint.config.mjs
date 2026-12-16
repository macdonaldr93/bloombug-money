import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'docs', 'examples'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // All decimal arithmetic goes through src/decimal.ts.
    files: ['src/**/*.ts'],
    ignores: ['src/decimal.ts', 'src/decimal.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'bigdecimal.js',
              message: 'Use the helpers in src/decimal.ts instead.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  prettier
);
