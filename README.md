# WiseAccess

**TLS certificate monitoring tool for security teams.** A browser extension checks TLS certificates on an organisation's domains in the background and flags expired or non-compliant certificates in a central admin dashboard, so employees aren't interrupted.

> Portfolio copy of a University of Queensland capstone project. Published with the team's permission.

![Dashboard screenshot](docs/screenshots/dashboard_live.png)

## My Role
**UI/UX Designer & Frontend Contributor**

- Designed the product's UI and user flows: admin dashboard, login, settings, and the visual system for certificate status categories
- Created wireframes and high-fidelity mockups in Figma
- Contributed to the React frontend, implementing parts of settings and dashboard from my designs
- Worked with the developers to make sure the UI matched the backend API and the extension's scan data

## Design
Figma designs alongside the final build.

**Dashboard**
| Figma: summary cards | Figma: certificate table | Final build |
|---|---|---|
| ![](docs/screenshots/dashboard_design_cards.png) | ![](docs/screenshots/dashboard_design_table.png) | ![](docs/screenshots/dashboard_live.png) |

**Connected devices**
| Figma | Final build |
|---|---|
| ![](docs/screenshots/connected_devices_design.png) | ![](docs/screenshots/connected_devices_live.png) |

**Website certificate card**
| Figma | Final build |
|---|---|
| ![](docs/screenshots/website_card_design.png) | ![](docs/screenshots/website_card_live.png) |

## How It Works
1. A **browser extension** (Manifest V3) runs on employee machines (Chrome, Edge, Brave, Vivaldi).
2. When a monitored domain is visited, a **native messaging host** extracts the TLS certificate.
3. The certificate is checked against policy (TLS version, expiry, domain matching).
4. Results are saved locally and synced to the **backend API**.
5. Admins review reports and manage policies in the **web dashboard**.

## Features
- Background certificate scanning that doesn't interrupt employees
- Policy checks for TLS version, expiry, key size and domain match
- React admin dashboard with categorised reports and recent alerts
- Admin sign-up and login with JWT and bcrypt
- Extension clients enrol with per-device API keys (stored hashed)
- Dockerised dashboard deployed to Azure, with CI on GitHub Actions

## Tech Stack
| Area | Tech |
|---|---|
| Frontend | React, Vite, JavaScript |
| Backend | Node.js, PostgreSQL (Azure Flexible Server) |
| Extension | Chrome Manifest V3, Native Messaging |
| Auth | JWT, bcrypt, hashed API keys |
| DevOps | Docker, Azure, GitHub Actions |
| Design | Figma |

## Screenshots
| Dashboard | Settings | Connected devices |
|---|---|---|
| ![](docs/screenshots/dashboard_live.png) | ![](docs/screenshots/settings_live.png) | ![](docs/screenshots/connected_devices_live.png) |

## Running Locally

**Prerequisites:** Node.js 18+ (20+ recommended), a Chromium-based browser, and a PostgreSQL database.

```bash
npm install              # installs extension, web-app and backend workspaces
npm run dev:web          # start the dashboard
npm run start:backend    # start the API (needs backend/.env)
```

`backend/.env`:
```env
DB_HOST=your-db-host
DB_USER=your-db-user
DB_PASSWORD=your-db-password
DB_NAME=postgres
DB_PORT=5432
DB_SSL=true
JWT_SECRET=your-random-secret
```

**Load the extension:** open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and select `extension/`.

**Register the native host:** in `native-host/agent/`, run `./register.ps1` (Windows, PowerShell as admin) or `./register.sh` (Mac/Linux), then restart the browser.

**Admin account:** create one on the dashboard's sign-up page, then log in.

**Quality checks:**
```bash
npm run test:extension   # extension architecture verification
npm run lint:web         # lint the dashboard
npm run build:web        # production build
```

## Repository Layout
```
extension/     Browser extension (Manifest V3)
web-app/       React/Vite admin dashboard (deployed via Docker)
backend/       Node.js API
native-host/   OS-level TLS certificate extraction agent
docs/          Architecture, deployment and configuration docs
```

## Documentation
- [Architecture](docs/architecture.md)
- [Deployment](docs/deployment.md)
- [Configuration](docs/config-files.md)
- [Project Status](docs/project-status.md)

## Team
Millennium · Kenan · Rison · Tarik · Kai · Odara · Jiong

**Kenan (Nooldes):** UI/UX design, frontend

## License
[MIT](LICENSE)
