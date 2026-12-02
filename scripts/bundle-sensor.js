/**
 * Packages the extension and native host for a specific backend URL.
 */

const fs = require('node:fs');
const path = require('node:path');

const AZURE_URL = process.argv[2] || "http://localhost:5000";
const DIST_PARENT = path.join(__dirname, '..', 'dist');
const DIST_DIR = path.join(DIST_PARENT, 'final_sensor');
const TEMP_DIR = path.join(DIST_PARENT, `_build_tmp_${Date.now()}`);

console.log(`[WiseAccess] Bundling sensor for: ${AZURE_URL}`);

// Build into a temp directory first, then swap into dist.
// This avoids failures when Chrome or OneDrive locks the old dist folder.
fs.mkdirSync(TEMP_DIR, { recursive: true });

// Copy and configure extension
const extSrc = path.join(__dirname, '..', 'extension');
const extDist = path.join(TEMP_DIR, 'extension');
fs.cpSync(extSrc, extDist, { recursive: true });

const swPath = path.join(extDist, 'src', 'background', 'service_worker.js');
let swContent = fs.readFileSync(swPath, 'utf8');

// Swap local URL for cloud endpoint
const cloudUrl = `${AZURE_URL.replace(/\/+$/, "")}/api`;
swContent = swContent.replace(
    /backendBaseUrl:\s*"http:\/\/127\.0\.0\.1:\d+\/api"/,
    `backendBaseUrl: "${cloudUrl}"`
);
fs.writeFileSync(swPath, swContent);

// Copy and configure native host
const hostSrc = path.join(__dirname, '..', 'native-host');
const hostDist = path.join(TEMP_DIR, 'native-host');
fs.cpSync(hostSrc, hostDist, { recursive: true });

// Whitelist extension ID in manifest
const EXT_ID = process.argv[3] || "*";
const manifestPath = path.join(hostDist, 'agent', 'com.company.tls_agent.json');
let manifestContent = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

if (EXT_ID !== "*") {
    manifestContent.allowed_origins = [`chrome-extension://${EXT_ID}/`];
    fs.writeFileSync(manifestPath, JSON.stringify(manifestContent, null, 4));
}

// Generate a self-contained install.bat pointing at the dist folder
const distInstallPath = path.join(hostDist, 'install.bat');
const distInstallContent = `@echo off
SETLOCAL EnableDelayedExpansion

echo [WiseAccess] Starting setup...

set "BASE_DIR=%~dp0"
set "HOST_PATH=%BASE_DIR%agent\\agent.bat"
set "JSON_PATH=!HOST_PATH:\\=\\\\!"

echo [WiseAccess] Host Path: %HOST_PATH%

set "MANIFEST=%BASE_DIR%agent\\com.company.tls_agent.json"
if not exist "%MANIFEST%" (
    echo [ERROR] Manifest not found at: %MANIFEST%
    exit /b 1
)

powershell -Command "$json = Get-Content '%MANIFEST%' | ConvertFrom-Json; $json.path = '%JSON_PATH%'; $json | ConvertTo-Json | Set-Content '%MANIFEST%'"

set "REG_KEY=com.company.tls_agent"
REG ADD "HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\%REG_KEY%" /ve /t REG_SZ /d "%MANIFEST%" /f >nul
REG ADD "HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\%REG_KEY%" /ve /t REG_SZ /d "%MANIFEST%" /f >nul
REG ADD "HKCU\\Software\\BraveSoftware\\Brave-Browser\\NativeMessagingHosts\\%REG_KEY%" /ve /t REG_SZ /d "%MANIFEST%" /f >nul
REG ADD "HKCU\\Software\\Vivaldi\\NativeMessagingHosts\\%REG_KEY%" /ve /t REG_SZ /d "%MANIFEST%" /f >nul

echo [WiseAccess] Registered for Chrome, Edge, Brave, and Vivaldi.
echo [WiseAccess] Done.
pause
`;
fs.writeFileSync(distInstallPath, distInstallContent);

// Move temp build into final dist location.
// try delete-then-rename first (clean). If the old dir is locked
// by Chrome or OneDrive, fall back to copying over the top of it.
if (fs.existsSync(DIST_DIR)) {
    try {
        fs.rmSync(DIST_DIR, { recursive: true });
    } catch (e) {
        if (e.code === 'EPERM' || e.code === 'EBUSY') {
            console.log('[WiseAccess] dist is locked - overwriting files in-place...');
            // Copy new build over the locked dir (overwrites individual files)
            fs.cpSync(TEMP_DIR, DIST_DIR, { recursive: true, force: true });
            // Clean up temp dir
            try { fs.rmSync(TEMP_DIR, { recursive: true }); } catch { }
            // Best-effort cleanup of stale temp dirs from previous runs
            for (const entry of fs.readdirSync(DIST_PARENT)) {
                if (entry.startsWith('_build_tmp_')) {
                    try { fs.rmSync(path.join(DIST_PARENT, entry), { recursive: true }); } catch { }
                }
            }
            console.log(`[WiseAccess] Bundle created: ${DIST_DIR}`);
            console.log(`[WiseAccess] Now run: dist\\final_sensor\\native-host\\install.bat`);
            process.exit(0);
        }
        throw e;
    }
}
fs.renameSync(TEMP_DIR, DIST_DIR);

console.log(`[WiseAccess] Bundle created: ${DIST_DIR}`);
console.log(`[WiseAccess] Now run: dist\\final_sensor\\native-host\\install.bat`);
