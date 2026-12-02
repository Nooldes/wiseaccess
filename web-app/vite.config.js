/**
 * @file vite.config.js
 * @description Build and dev-server configuration for the React dashboard app.
 *
 * This file intentionally stays minimal because the current frontend scope only
 * needs the default Vite pipeline plus React fast-refresh support.
 */

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// React plugin enables JSX transform and HMR behaviour expected by this project.
// Additional plugins should be added here only when there is a clear build/runtime need.
export default defineConfig({
  plugins: [react()],
  // Forwards /api/* calls from the dev server to the local backend so frontend
  // fetches can stay relative and match the deployed Nginx routing defined in
  // web-app/nginx.conf. Keeps dev and prod request paths matching.
  // REF: https://vite.dev/config/server-options.html#server-proxy
  server: {
	  proxy: {
		  '/api': `http://127.0.0.1:5000`
	  }
  }
})
