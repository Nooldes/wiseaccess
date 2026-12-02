/**
 * Packages the extension and native host for a specific backend URL.
 */

const fs = require('node:fs');
const path = require('node:path');

const AZURE_URL = process.argv[2] || "http://localhost:5000";
const DIST_DIR = path.join(__dirname, '..', 'dist', 'final_sensor');

console.log(`[WiseAccess] Bundling sensor for: ${AZURE_URL}`);

// Clean dist dir
if (fs.existsSync(DIST_DIR)) {
    fs.rmSync(DIST_DIR, { recursive: true });
}
fs.mkdirSync(DIST_DIR, { recursive: true });

// Copy and configure extension
const extSrc = path.join(__dirname, '..', 'extension');
const extDist = path.join(DIST_DIR, 'extension');
fs.cpSync(extSrc, extDist, { recursive: true });

const swPath = path.join(extDist, 'src', 'background', 'service_worker.js');
let swContent = fs.readFileSync(swPath, 'utf8');

// Swap local URL for cloud endpoint
const cloudUrl = `${AZURE_URL.replace(/\/+$/, "")}/api`;
swContent = swContent.replace(
    /backendBaseUrl:\s*"http:\/\/127.0.0.1:5000\/api"/,
    `backendBaseUrl: "${cloudUrl}"`
);
fs.writeFileSync(swPath, swContent);

// Copy and configure native host
const hostSrc = path.join(__dirname, '..', 'native-host');
const hostDist = path.join(DIST_DIR, 'native-host');
fs.cpSync(hostSrc, hostDist, { recursive: true });

// Whitelist extension ID in manifest
const EXT_ID = process.argv[3] || "*"; 
const manifestPath = path.join(hostDist, 'agent', 'com.company.tls_agent.json');
let manifestContent = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

if (EXT_ID !== "*") {
    manifestContent.allowed_origins = [`chrome-extension://${EXT_ID}/`];
    fs.writeFileSync(manifestPath, JSON.stringify(manifestContent, null, 4));
}

console.log(`[WiseAccess] Bundle created: ${DIST_DIR}`);
