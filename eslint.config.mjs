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
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { requireDefaultForNonUnion: true },
      ],
      curly: ['error', 'multi-line'],
      'no-else-return': ['error', { allowElseIf: false }],
      'object-shorthand': 'error',
      'logical-assignment-operators': [
        'error',
        'always',
        { enforceForIfStatements: true },
      ],
      'symbol-description': 'error',
      'no-lonely-if': 'error',
      'no-useless-return': 'error',
      'prefer-template': 'error',
      'prefer-arrow-callback': 'error',
      'operator-assignment': 'error',
      'prefer-exponentiation-operator': 'error',
      'no-useless-concat': 'error',
      'no-useless-rename': 'error',
      'no-useless-computed-key': 'error',
      'no-unneeded-ternary': 'error',
      'default-case-last': 'error',
      'no-self-compare': 'error',
      'no-template-curly-in-string': 'error',
      'array-callback-return': 'error',
      'no-constructor-return': 'error',
      'no-unreachable-loop': 'error',
      'no-sequences': 'error',
      'no-labels': 'error',
      'no-void': 'error',
      radix: 'error',
      yoda: 'error',
      'no-useless-call': 'error',
      'no-object-constructor': 'error',
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-implied-eval': 'error',
      'no-proto': 'error',
      'no-shadow': 'off',
      '@typescript-eslint/no-shadow': 'error',
      '@typescript-eslint/naming-convention': [
        'error',
        {
          selector: 'default',
          format: ['camelCase'],
          leadingUnderscore: 'allow',
        },
        {
          selector: 'variable',
          modifiers: ['const'],
          format: ['camelCase', 'UPPER_CASE', 'PascalCase'],
        },
        { selector: 'typeLike', format: ['PascalCase'] },
        // A parameter that holds a class is named like one.
        {
          selector: 'parameter',
          format: ['camelCase', 'PascalCase'],
          leadingUnderscore: 'allow',
        },
        // Destructured names follow the API they come from: Stripe and
        // Shopify use snake_case.
        {
          selector: ['parameter', 'variable'],
          modifiers: ['destructured'],
          format: null,
        },
        // Mint#Money is a factory named after the type it makes.
        {
          selector: 'classMethod',
          filter: { regex: '^Money$', match: true },
          format: null,
        },
        {
          selector: [
            'objectLiteralProperty',
            'objectLiteralMethod',
            'typeProperty',
            'import',
          ],
          format: null,
        },
      ],
      'func-style': ['error', 'declaration'],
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
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.test.ts'],
    rules: {
      'max-lines-per-function': [
        'error',
        { max: 30, skipBlankLines: true, skipComments: true },
      ],
      complexity: ['error', 15],
      'max-depth': ['error', 3],
      'max-params': ['error', 5],
      'no-extend-native': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['node:*'], message: 'The library runs in browsers.' },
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
        {
          assertFunctionNames: [
            'expect',
            'expectTypeOf',
            'expectVectors',
            'fc.assert',
          ],
        },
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
