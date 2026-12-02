# Configuration Files

This guide details the core configuration files for the WiseAccess monorepo.

## 1. Project Root

| File | Role |
| :--- | :--- |
| `Dockerfile` | **Unified Container Build.** Packages the React frontend and Node backend into a single image. |
| `package.json` | Root workspace manager. Orchestrates scripts across all sub-folders. |
| `.github/workflows/ci.yml` | Automated pipeline for linting, building, and architecture verification. |
| `.gitignore` | Standard exclusion list for `node_modules`, build artifacts, and local secrets. |

## 2. Sensor (Extension & Native Host)

| File | Role |
| :--- | :--- |
| `extension/manifest.json` | The Chrome Extension contract. Defines permissions (storage, nativeMessaging) and background scripts. |
| `native-host/agent/com.company.tls_agent.json` | The Native Messaging manifest. Tells the browser how to find and launch the extraction agent. |
| `native-host/agent/user_config.json` | Stores the API Key, Azure URL, and Enrolment Token for device registration. |
| `scripts/bundle-sensor.js` | **Enterprise Bundler.** Automatically injects the Cloud URL and Extension ID into the sensor files for distribution. |

## 3. Sub-Packages

| File | Role |
| :--- | :--- |
| `backend/src/server.js` | The API and static file server. Handles the database sync and serves the dashboard. |
| `web-app/vite.config.js` | Configuration for the React frontend build process. |
| `extension/tests/run-requirements.js` | Custom script to verify the extension meets project architecture requirements. |

---

## Environment Variables (.env)

The backend requires the following variables for database connectivity:
- `DB_HOST`: The Azure PostgreSQL endpoint.
- `DB_USER`: The database admin username.
- `DB_PASSWORD`: The database password.
- `DB_NAME`: The database name (usually `postgres`).
- `DB_SSL`: Must be set to `true` for Azure connectivity.
- `JWT_SECRET`: Secret key for signing admin authentication tokens.