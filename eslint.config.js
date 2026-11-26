import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'mobile']), // mobile/ has its own lint (npm run lint in mobile/)
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
  {
    // ZC 141: release scripts run in Node.
    files: ['scripts/**/*.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // ZC 003: push-sw.js runs inside the service worker (imported by the
    // generated sw.js), so it has service worker globals such as `clients`.
    files: ['public/push-sw.js'],
    languageOptions: { globals: globals.serviceworker },
  },
])
