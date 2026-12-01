import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: ['lib/**', 'node_modules/**', 'test-results/**', 'playwright-report/**', '_site/**', '_desktop/**'],
  },
  js.configs.recommended,
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser },
    },
  },
  {
    files: ['src/boot.js'],
    languageOptions: { sourceType: 'script' },
  },
  {
    files: ['scripts/service-worker.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: { ...globals.serviceworker } },
  },
  {
    files: ['scripts/**/*.mjs', 'desktop/**/*.mjs', 'test/**/*.js', 'playwright.config.js', 'eslint.config.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
  },
  {
    // the desktop application's preload script: Electron runs it as CommonJS
    files: ['desktop/**/*.cjs'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser } },
  },
  {
    // drives the desktop application's page as the browser tests drive the web page
    files: ['scripts/desktop-check.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ['test/e2e/**/*.js'],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
  },
];
