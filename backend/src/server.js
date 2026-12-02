/**
 * @file server.js
 * @description HTTP backend for the WiseAccess inspector dashboard.
 *
 * Responsibilities:
 * - Exposes the JSON API surface for the React dashboard UI.
 * - Persists and manages TLS scan data in Azure PostgreSQL.
 * - Synchronizes real-time state updates from the browser extension.
 * - Handles auto-initialization of the database schema on server boot.
 * - Serves as the central compliance reporting hub for the enterprise.
 * 
 * NOTE: This service maintains a connection pool to Azure PostgreSQL 
 * configured via environment variables.
 */

import http from "node:http";
import { DEFAULT_STATE } from "./defaultState.js";
import { query } from "./db.js";
import { signup, login, authenticateToken } from "./auth.js";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HOST = process.env.HOST ?? "0.0.0.0";
const PORT = Number(process.env.PORT ?? 80);

// REVERTED: Settings are back to in-memory for this sprint.
let state = JSON.parse(JSON.stringify(DEFAULT_STATE));

// Metadata for runtime tracking
let metadata = {
  updatedAt: new Date().toISOString(),
  lastExtensionSyncAt: null
};

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET,PUT,OPTIONS"
};

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, JSON_HEADERS);
  response.end(JSON.stringify(payload, null, 2));
}

function getRoutePath(pathname) {
  // Treats '/api/...' and bare routes as the same endpoint so the backend works
  // both behind the frontend proxy and when opened directly in the browser.
  const trimmed = pathname.replace(/\/+$/, "") || "/";

  if (trimmed === "/api") {
    return "/";
  }

  if (trimmed.startsWith("/api/")) {
    return trimmed.slice(4) || "/";
  }

  return trimmed;
}

async function readJsonBody(request) {
  // This backend only accepts small JSON payloads, reading the whole body
  // into memory keeps makes it easy to debug.
  const chunks = [];
  let totalSize = 0;

  for await (const chunk of request) {
    totalSize += chunk.length;

    if (totalSize > 1024 * 1024) {
      throw new Error("Request body exceeds 1MB limit.");
    }

    chunks.push(chunk);
  }

  if (chunks.length === 0) {
    return {};
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function sortScans(scans) {
  // Assumed newest-first ordering preferred
  return [...scans].sort((left, right) => {
    return new Date(right.checkedAt).getTime() - new Date(left.checkedAt).getTime();
  });
}

/**
 * Aggregates scan data from the database to build the dashboard overview.
 * Calculates totals for compliant, expiring, and non-compliant certificates.
 * @returns {Promise<Object>} The dashboard summary object.
 */
async function buildSummary() {
  const result = await query(`
    SELECT 
      status, 
      COUNT(*) as count 
    FROM scans 
    GROUP BY status
  `);
  
  const counts = {
    compliant: 0,
    expiring: 0,
    "non compliant": 0
  };

  result.rows.forEach(row => {
    if (Object.prototype.hasOwnProperty.call(counts, row.status)) {
      counts[row.status] = parseInt(row.count, 10);
    }
  });

  return [
    { type: "compliant", number: counts.compliant },
    { type: "expiring", number: counts.expiring },
    { type: "non compliant", number: counts["non compliant"] }
  ];
}

/**
 * Fetches the latest scans and summary data to build the full dashboard payload.
 * Maps raw database rows to the camelCase JSON format required by the frontend.
 * @returns {Promise<Object>} The complete dashboard state.
 */
async function buildDashboardPayload() {
  const summary = await buildSummary();
  const recentScansResult = await query(`
    SELECT * FROM scans 
    ORDER BY checked_at DESC 
    LIMIT 6
  `);

  // Transform DB rows back to the camelCase format the frontend expects
  const recentScans = recentScansResult.rows.map(row => ({
    id: row.id,
    domain: row.domain,
    status: row.status,
    checkedAt: row.checked_at,
    issuer: row.issuer,
    expiresAt: row.expires_at,
    tlsVersion: row.tls_version,
    daysUntilExpiry: row.days_until_expiry,
    issues: row.issues || []
  }));

  return {
    generatedAt: metadata.updatedAt,
    summary: summary,
    recentScans: recentScans,
    settings: {
      profile: state.settings.policyProfile,
      minTls: state.settings.minimumTlsVersion,
      expiryThreshold: state.settings.expiringSoonDays,
      domainCount: state.settings.organizationDomains.length,
      alerts: state.settings.notificationsEnabled,
      refreshRate: state.settings.autoRefreshSeconds
    }
  };
}

function mergeSettings(update = {}) {
  state.settings = {
    ...state.settings,
    ...update
  };
}

function applyExtensionSettings(body) {
  if (!body.policyProfile && !body.userPreferences) {
    return;
  }

  mergeSettings({
    policyProfile: body.policyProfile?.profileName ?? body.policyProfile?.policyProfile ?? state.settings.policyProfile,
    minimumTlsVersion: body.policyProfile?.minimumTlsVersion ?? state.settings.minimumTlsVersion,
    expiringSoonDays: Number(body.policyProfile?.expiringSoonDays) || state.settings.expiringSoonDays,
    organizationDomains: Array.isArray(body.policyProfile?.organizationDomains)
      ? body.policyProfile.organizationDomains
      : state.settings.organizationDomains,
    notificationsEnabled: typeof body.userPreferences?.notificationsEnabled === "boolean"
      ? body.userPreferences.notificationsEnabled
      : state.settings.notificationsEnabled,
    autoRefreshSeconds: Number(body.userPreferences?.autoRefreshSeconds) || state.settings.autoRefreshSeconds
  });
}

// TODO(Integration): Align extension sync contract schema with extension/src/background/service_worker.js
async function applyExtensionScans(body) {
  if (!Array.isArray(body.sessionReport?.scans)) {
    return;
  }

  for (const scan of body.sessionReport.scans) {
    const id = scan.id ?? `scan-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const domain = String(scan.domain ?? "unknown.internal");
    const status = String(scan.status ?? "compliant").toLowerCase();
    const checkedAt = scan.checkedAt ?? new Date().toISOString();
    const issuer = scan.issuer ?? "Unknown Issuer";
    const expiresAt = scan.expiresAt ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const tlsVersion = scan.tlsVersion ?? "TLS 1.2";
    const daysUntilExpiry = Number(scan.daysUntilExpiry) || 0;
    const issues = JSON.stringify(Array.isArray(scan.issues) ? scan.issues : []);

    // Upsert scan results to handle duplicates from multiple sensors
    await query(`
      INSERT INTO scans (id, domain, status, checked_at, issuer, expires_at, tls_version, days_until_expiry, issues)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (id) DO UPDATE SET
        domain = EXCLUDED.domain,
        status = EXCLUDED.status,
        checked_at = EXCLUDED.checked_at,
        issuer = EXCLUDED.issuer,
        expires_at = EXCLUDED.expires_at,
        tls_version = EXCLUDED.tls_version,
        days_until_expiry = EXCLUDED.days_until_expiry,
        issues = EXCLUDED.issues
    `, [id, domain, status, checkedAt, issuer, expiresAt, tlsVersion, daysUntilExpiry, issues]);
  }
}

const server = http.createServer(async (request, response) => {
  if (!request.url) {
    sendJson(response, 400, { error: "Request URL is missing." });
    return;
  }

  if (request.method === "OPTIONS") {
    // Reply to CORS preflight requests early so browser-based clients can send
    // JSON requests without hitting the main route logic.
    response.writeHead(204, JSON_HEADERS);
    response.end();
    return;
  }

  const url = new URL(request.url, `http://${request.headers.host ?? "localhost"}`);
  const routePath = getRoutePath(url.pathname);

  try {
    // --- AUTHENTICATION ROUTES ---
    if (request.method === "POST" && routePath === "/auth/signup") {
      const body = await readJsonBody(request);
      try {
        const user = await signup(body.email, body.password);
        sendJson(response, 201, { message: "User created successfully", user });
      } catch (err) {
        sendJson(response, 400, { error: err.message });
      }
      return;
    }

    if (request.method === "POST" && routePath === "/auth/login") {
      const body = await readJsonBody(request);
      try {
        const result = await login(body.email, body.password);
        sendJson(response, 200, result);
      } catch (err) {
        sendJson(response, 401, { error: "Authentication failed", details: err.message });
      }
      return;
    }

    // --- PROTECTED ROUTES ---
    if (request.method === "GET" && routePath === "/dashboard") {
      // For Task 2, we protect the dashboard view
      if (!authenticateToken(request)) {
        sendJson(response, 401, { error: "Unauthorized. Please log in." });
        return;
      }

      const payload = await buildDashboardPayload();
      sendJson(response, 200, payload);
      return;
    }

    if (request.method === "GET" && routePath === "/settings") {
      if (!authenticateToken(request)) {
        sendJson(response, 401, { error: "Unauthorized. Please log in." });
        return;
      }
      sendJson(response, 200, { settings: state.settings });
      return;
    }

    if (request.method === "PUT" && routePath === "/settings") {
      if (!authenticateToken(request)) {
        sendJson(response, 401, { error: "Unauthorized. Please log in." });
        return;
      }
      const body = await readJsonBody(request);

      if (!body || typeof body !== "object" || Array.isArray(body)) {
        sendJson(response, 400, { error: "Settings payload must be a JSON object." });
        return;
      }

      mergeSettings(body);
      metadata.updatedAt = new Date().toISOString();
      sendJson(response, 200, { message: "Settings updated (In-Memory)." });
      return;
    }

    if (request.method === "PUT" && routePath === "/extension/state") {
      // The extension pushes its latest browser-side state here after saving to
      // chrome.storage.local. The backend mirrors that state for the dashboard.
      const body = await readJsonBody(request);

      if (!body || typeof body !== "object" || Array.isArray(body)) {
        sendJson(response, 400, { error: "Extension sync payload must be a JSON object." });
        return;
      }

      await applyExtensionScans(body);
      applyExtensionSettings(body);
      metadata.updatedAt = new Date().toISOString();
      metadata.lastExtensionSyncAt = new Date().toISOString();

      sendJson(response, 200, {
        message: "Extension state mirrored to Azure Cloud (Scans Persistent).",
        generatedAt: metadata.updatedAt,
        lastExtensionSyncAt: metadata.lastExtensionSyncAt
      });
      return;
    }

    // Serve static files for React dashboard in production
    const staticPath = path.join(__dirname, "dist", routePath === "/" ? "index.html" : routePath);

    if (fs.existsSync(staticPath) && fs.lstatSync(staticPath).isFile()) {
      const ext = path.extname(staticPath);
      const contentTypes = {
        ".html": "text/html",
        ".js": "application/javascript",
        ".css": "text/css",
        ".png": "image/png",
        ".svg": "image/svg+xml",
        ".ico": "image/x-icon"
      };
      
      response.writeHead(200, { "Content-Type": contentTypes[ext] || "text/plain" });
      fs.createReadStream(staticPath).pipe(response);
      return;
    }

    // SPA fallback: return index.html for non-API routes to let React Router handle them
    if (!routePath.startsWith("/api")) {
      const indexPath = path.join(__dirname, "dist", "index.html");
      if (fs.existsSync(indexPath)) {
        response.writeHead(200, { "Content-Type": "text/html" });
        fs.createReadStream(indexPath).pipe(response);
        return;
      }
    }

    sendJson(response, 404, {
      error: `No route matches ${request.method} ${routePath}.`
    });
  } catch (error) {
    // Keep error responses generic for clients while still logging details to
    // the server console for local debugging.
    console.error(error);
    sendJson(response, 500, {
      error: "Internal server error.",
      message: error.message
    });
  }
});

async function initializeDatabase() {
  try {
    console.log("Checking database schema...");
    await query(`
      CREATE TABLE IF NOT EXISTS scans (
        id TEXT PRIMARY KEY,
        domain TEXT NOT NULL,
        status TEXT NOT NULL,
        checked_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        issuer TEXT,
        expires_at TIMESTAMP WITH TIME ZONE,
        tls_version TEXT,
        days_until_expiry INTEGER,
        issues JSONB
      )
    `);
    console.log("Database schema (scans) is ready.");

    // Initialize Users table for Authentication (Task 2)
    await query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT DEFAULT 'admin',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log("Database schema (users) is ready.");
  } catch (err) {
    console.error("Failed to initialize database:", err);
    process.exit(1);
  }
}

// Initialize database and then start the server
initializeDatabase().then(() => {
  server.listen(PORT, HOST, () => {
    console.log(`WiseAccess backend listening on http://${HOST}:${PORT}`);
  });
});
