import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['app/public/', 'playwright-report/', 'test-results/'] },
  js.configs.recommended,
  {
    files: ['app/js/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['*.js', 'scripts/**/*.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // Playwright specs run in Node but pass callbacks that run in the browser.
    files: ['app/tests/**/*.js', 'capture-screenshots.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    rules: {
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
];
