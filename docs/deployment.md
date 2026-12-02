# Deployment Guide

This guide covers building the unified dashboard container and bundling the sensor for enterprise distribution.

## Unified Dashboard (Docker/Azure)

The dashboard and backend are packaged into a single Docker image. The Node.js server serves the compiled React assets directly on port 80.

### 1. Build the image
Run this from the project root. If you are on an ARM machine (Mac M1/M2), you must target `linux/amd64` for Azure.

```bash
# Standard build
docker build -t <username>/tlscertwa:latest .

# Cross-platform build (for Azure compatibility)
docker build --platform linux/amd64 -t <username>/tlscertwa:latest .
```

### 2. Push to Docker Hub
```bash
docker login
docker push <username>/tlscertwa:latest
```

### 3. Azure Setup
1. Create an **App Service for Containers** (Linux).
2. Point it to your Docker Hub image.
3. Set **Environment Variables** in the Azure Portal:
   - `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true`
   - `JWT_SECRET`
4. The app runs on **Port 80** by default.

---

## Enterprise Sensor Bundle

The sensor (Extension + Native Host) must be configured with your Azure URL before distribution.

### 1. Generate the Bundle
Use the automated bundler script to inject your cloud URL and extension ID:

```bash
node scripts/bundle-sensor.js <YOUR_AZURE_URL> <YOUR_EXTENSION_ID>
```

This creates a clean package in `dist/final_sensor/`.

### 2. Distribution
1. Zip the `dist/final_sensor` folder.
2. Send the ZIP to the employee/tester.
3. The employee extracts and runs `native-host/install.bat`.
4. The employee loads the extension in Chrome from the `extension/` folder.

> [!NOTE]
> **Developer Setup:** When running from source (outside the `dist/` folder), the `install.bat` script automatically replaces the `<REPLACE_WITH_EXTENSION_ID>` and path placeholders in the native manifest.

---

## Database (PostgreSQL)

The project uses **Azure Database for PostgreSQL (Flexible Server)**. 
- Enable "Allow access to Azure services" in the Networking tab.
- Use the connection string details in your Azure Web App environment variables.

## Troubleshooting

- **Image fails on Azure:** Ensure it was built with `--platform linux/amd64`.
- **Scan results not appearing:** Check the extension's service worker console for connection errors. Ensure the `install.bat` was run to register the native host.
- **Permission Denied (Registry):** Run the terminal or `install.bat` as Administrator.
