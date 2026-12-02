/**
 * @file eslint.config.js
 * @description Flat ESLint configuration for the React/Vite dashboard app.
 *
 * Goals:
 * - Enforce baseline JavaScript correctness checks.
 * - Apply React hook safety rules.
 * - Keep lint behaviour aligned with Vite's React refresh expectations.
 */

import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // Ignore generated build output so lint focuses on source code.
  globalIgnores(['dist']),
  {
    // Apply lint rules to JavaScript and JSX source files.
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      // Browser globals are required for client-side React code.
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      // Uppercase identifiers are allowed for exported constants and enums.
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]' }],
    },
  },
])
