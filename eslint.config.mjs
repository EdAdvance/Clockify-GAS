import js from '@eslint/js';
import { defineConfig } from 'eslint/config';

export default defineConfig([
  js.configs.recommended,
  {
    files: ['apps-script/**/*.gs'],
    languageOptions: {
      sourceType: 'script',
      globals: {
        SpreadsheetApp: 'readonly', GmailApp: 'readonly', Gmail: 'readonly', PropertiesService: 'readonly',
        CacheService: 'readonly', UrlFetchApp: 'readonly', Utilities: 'readonly', console: 'readonly',
      },
    },
    // Top-level functions are menu entry points that Apps Script calls by name.
    rules: { 'no-unused-vars': ['error', { vars: 'local' }] },
  },
  {
    files: ['dev/test-audit.js'],
    languageOptions: { sourceType: 'script' },
    // Runs in one scope with BillingAudit.gs and the runner's ROWS.
    rules: { 'no-undef': 'off' },
  },
  {
    files: ['**/*.mjs'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly', URL: 'readonly' } },
  },
]);
