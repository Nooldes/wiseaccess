# Project Status

## Delivery Progress

| Component | Status | Description |
|-----------|--------|-------------|
| **Unified Cloud** | ✅ Complete | Single Docker container (React + Node) deployed to Azure App Service on Port 80. |
| **Persistence** | ✅ Complete | Full sync between sensors and Azure PostgreSQL database. |
| **Auth System** | ✅ Complete | Secure IT Admin login with JWT tokens and password hashing. |
| **Enterprise Bundler** | ✅ Complete | Script to automate Cloud URL injection and security whitelisting for distribution. |
| **Native Agent** | ✅ Complete | Cross-platform installers (`install.bat` and `register.sh`) for TLS extraction. |

## Feature Status

- [x] **Centralized Sync:** Extension state is mirrored to the Azure DB.
- [x] **Policy Enforcement:** TLS version and expiry thresholds are evaluated locally.
- [x] **Silent Operation:** Zero interruption for employees during certificate scans.
- [x] **Admin Dashboard:** Real-time view of compliance status across the organization.

## Future / Out of Scope

The following items were researched but are not part of the current production delivery:

- **Popup UI:** A skeleton exists in the extension folder, but we chose to keep the sensor strictly silent to prevent user distraction.
- **Content Scripts:** Stubs are included for future page-level compliance indicators, but are currently disabled to minimize browser overhead.
- **XSS/CSRF Hardening:** Basic protection is in place; further hardening is a logical next step for the security roadmap.

## Automation

- **Bundling:** Run `node scripts/bundle-sensor.js` to create a fresh distribution package.
- **Deployment:** Handled via GitHub Actions CI and Azure Deployment Center.
