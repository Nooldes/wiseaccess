# WiseAccess

WiseAccess is a TLS certificate monitoring tool for security teams. It uses a browser extension to inspect TLS certificates on organization domains, flagging expired or non-compliant certs in a web dashboard.

The tool runs in the background so employees are not interrupted. Scans are collected and sent to the central dashboard for admin review.

![Dashboard screenshot](docs/screenshots/dashboard.png)
 
## My Role
**UI/UX Designer & Frontend Contributor**
 
- Designed the product's UI and user flows: admin dashboard, login, settings, and the visual system for certificate status categories
- Created wireframes and high-fidelity mockups in Figma
- Contributed to the React frontend, implementing parts of settings and dashboard from my designs
- Worked with the developers to make sure the UI matched the backend API and the extension's scan data


## How It Works

1. A **browser extension** runs on employee machines (Chrome, Edge, Brave, Vivaldi).
2. When a monitored domain is visited, a **native messaging host** extracts the TLS certificate.
3. The certificate is checked against policy (TLS version, expiry, domain matching).
4. Results are saved locally and synced to the **backend API**.
5. Admins view reports and manage policies via the **web dashboard**.

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) >= 18 (v20+ recommended)
- npm (ships with Node.js)
- A Chromium-based browser (Chrome, Edge, Brave, or Vivaldi)
- **Azure Database for PostgreSQL (Flexible Server)**

### Install dependencies

```bash
npm install
```

This installs dependencies across all workspaces (extension, web-app, backend).

### Run the dashboard locally

```bash
npm run dev:web          # Start the frontend dev server
npm run start:backend    # Start the backend API server (Requires .env file)
```

#### Backend Setup (.env)
Create a `.env` file in the `backend/` folder with the following variables:
```env
DB_HOST=wiseacess-db-ms.postgres.database.azure.com
DB_USER=wiseadmin
DB_PASSWORD=YOUR_PASSWORD
DB_NAME=postgres
DB_PORT=5432
DB_SSL=true
```

3. Click **Load unpacked** and select the `extension/` directory

### Configure Native Messaging (Local Testing)

Before the extension can scan certificates, you must register the native host on your machine. We have provided a script to automate this:

1. **Windows Users:**
   - Open PowerShell (as Administrator).
   - Navigate to `native-host/agent/`.
   - Run: `./register.ps1`
   - Restart Chrome.

2. **Mac/Linux Users:**
   - Open Terminal.
   - Navigate to `native-host/agent/`.
   - Run: `./register.sh`
   - Restart your browser.

### Authentication & Security
The dashboard is secured using **JWT (JSON Web Tokens)** and **bcrypt** password hashing.

**Default Admin Credentials (Local Testing):**
- **Email:** `admin@wiseaccess.com`
- **Password:** set your own via the signup endpoint

To secure your installation, add a `JWT_SECRET` to your `backend/.env` file.

### Run quality checks

```bash
npm run test:extension   # Extension architecture verification (R1-R6)
npm run lint:web         # Lint the dashboard frontend
npm run build:web        # Build the frontend for production
```

## Repository Layout

```
extension/       Browser extension (Manifest V3)
web-app/         React/Vite admin dashboard (deployed via Docker)
backend/         Node.js API serving dashboard state
native-host/     OS-level TLS certificate extraction agent
docs/            Project documentation
```

## Deployment

The web dashboard is containerised and deployed to **Azure** via Docker. See [docs/deployment.md](docs/deployment.md) for build instructions, Azure setup, and troubleshooting.

## Documentation

| Document | Description |
|----------|-------------|
| [Architecture](docs/architecture.md) | System design, project structure, and requirements coverage |
| [Deployment](docs/deployment.md) | Docker guide, Azure deployment, and CI pipeline |
| [Configuration](docs/config-files.md) | Detailed configuration file reference for all components |
| [Project Status](docs/project-status.md) | Current delivery status, pending work, and known gaps |

## Branch Strategy

- **Base branch:** `tlscertwa1.0.0`
- **Working branches:** `featurename/tlscertwa1.0.0`
- One issue and one PR per scoped change, CI green before merge

## Team

Millennium · Kenan · Rison · Tarik · Kai · Odara · Jiong

## License

[MIT](LICENSE)
