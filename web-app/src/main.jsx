/**
 * @file main.jsx
 * @description Frontend bootstrap entry for the dashboard app.
 *
 * Responsibilities:
 * - Mount the React application into the HTML root node.
 * - Wrap the app in StrictMode for development-time diagnostics.
 *
 * Why StrictMode is enabled:
 * It helps catch unsafe lifecycle side effects and other reliability issues
 * early in development without changing production runtime behaviour.
 */

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
