# Architecture

## System Overview

WiseAccess is a monorepo consisting of a browser-side sensor and a centralized dashboard.

```mermaid
%%{init: {
  'theme': 'base',
  'themeVariables': {
    'primaryColor': '#ffffff',
    'primaryTextColor': '#000000',
    'primaryBorderColor': '#000000',
    'lineColor': '#000000',
    'secondaryColor': '#ffffff',
    'tertiaryColor': '#ffffff',
    'edgeLabelBackground':'#ffffff'
  }
}}%%
flowchart LR
    subgraph Client ["Employee Machine"]
        E[Browser Extension]
        H[Native Host Agent]
        E <--> |stdio| H
    end

    subgraph Azure ["Web-App in Azure"]
        S[Unified Node.js App]
        D[(PostgreSQL Database)]
        S <--> |SQL| D
    end

    A((IT Admin)) -- Web --> S
    E -- Sync --> S

    style Client fill:#fff,stroke:#000,stroke-width:2px;
    style Azure fill:#fff,stroke:#000,stroke-width:2px;
```


### Sensor Suite (`extension/` & `native-host/`)

The sensor suite captures TLS data from employee browsers and evaluates compliance locally before syncing to the cloud.

- **Browser Extension:** Background service worker that monitors navigation and manages local state in `chrome.storage.local`.
- **Native Host:** A Node.js agent that extracts certificates using OS-level APIs. It communicates with the extension via `stdio`.

### Unified Dashboard (`backend/` & `web-app/`)

The dashboard is served from a single Docker container running a Node.js server.

- **Dashboard UI:** A React application compiled into static assets and served by Node.js.
- **Backend API:** Manages scan results, policy configurations, and JWT-based authentication.
- **Persistence:** Stores all persistent data in an **Azure PostgreSQL** database.

## Project Structure

```text
tlscertwa/
├── Dockerfile                 Unified production build (React + Node)
├── extension/                 Browser extension source
├── native-host/               Native Messaging agent
├── web-app/                   React dashboard source
├── backend/                   Node.js API source
├── scripts/                   
│   └── bundle-sensor.js       Enterprise distribution tool
├── dist/                      
│   └── final_sensor/          Generated enterprise package
└── docs/                      Project documentation
```

## Requirements Coverage

The extension architecture is validated by an automated requirement suite (`npm run test:extension`) that checks six functional requirements:

| ID | Requirement | What It Verifies |
|----|-------------|-----------------|
| R1 | Certificate inspection and policy evaluation | `nativeMessaging` permission, `webNavigation` permission, service worker declared |
| R2 | Organisation-owned domain filtering | Broad HTTPS host permission, content script match patterns |
| R3 | Compliant/non-compliant feedback | Compliance states and UI colour constants defined |
| R4 | Session compliance reporting | `storage` permission, `lastScanResult` storage key |
| R5 | Policy profile configuration | `policyProfile` and `userPreferences` storage keys |
| R6 | Multi-Chromium browser/OS support | Manifest V3, background type `module` |

These checks run locally via `npm run test:extension` and in CI on every push.
