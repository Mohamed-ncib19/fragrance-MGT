import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

/** Layer boundaries: renderer → shared, main → core → shared. */
const forbid = (group, message) => ({
  'no-restricted-imports': ['error', { patterns: [{ group, message }] }]
})

export default tseslint.config(
  { ignores: ['out', 'release', 'node_modules', 'drizzle', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: globals.node } },
  // These also hold functions that run inside the page.
  { files: ['scripts/**', 'tests/e2e/**'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  {
    rules: {
      // French typography needs non-breaking spaces in visible text.
      'no-irregular-whitespace': ['error', { skipStrings: true, skipTemplates: true, skipJSXText: true }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }]
    }
  },
  {
    files: ['src/shared/**'],
    rules: forbid(['electron', 'node:*', '@core/*', '@/*', '**/main/**'], 'shared must stay platform-neutral.')
  },
  {
    files: ['src/core/**'],
    rules: forbid(['electron', 'electron/*', '@/*', '**/main/**'], 'core must run without Electron.')
  },
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...forbid(['electron', 'node:*', '@core/*', '**/main/**'], 'The renderer has no privileged access.')
    }
  }
)
