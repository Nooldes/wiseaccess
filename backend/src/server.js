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
import { signup, login, authenticateToken, authenticateApiKey } from "./auth.js";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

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
  "Access-Control-Allow-Headers": "Content-Type,x-api-key,x-organisation-id,x-hostname",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS"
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


// Numeric rank for TLS versions so they can be compared with <, >=.
function tlsVersionRank(version) {
  if (!version) return -1;
  const map = {
    "TLSv1": 0,
    "TLSv1.0": 0,
    "TLSv1.1": 1,
    "TLSv1.2": 2,
    "TLSv1.3": 3,
  };
  return map[version] ?? -1;
}

// Check whether a scanned domain still matches any of the org's currently
// monitored patterns.
function matchesMonitoredDomains(domain, monitoredPatterns) {
  if (!Array.isArray(monitoredPatterns) || monitoredPatterns.length === 0) {
    return true;
  }
  const cleanDomain = String(domain || "").replace(/^www\./, "");
  const parts = cleanDomain.split(".");
  for (const pattern of monitoredPatterns) {
    const patternParts = String(pattern || "").split(".");
    if (patternParts.length !== parts.length) continue;
    const allMatch = patternParts.every(
      (segment, i) => segment === "*" || segment === parts[i]
    );
    if (allMatch) return true;
  }
  return false;
}

function reclassifyScan(row, policy) {
  const now = Date.now();
  const daysUntilExpiry = Math.floor((new Date(row.expires_at).getTime() - now) / 86400000);

  // Drop every issue whose in the list below as they depend on policy configurations, so we can
  // rebuild them from the stored data.
  let issues = (row.issues || []).filter((i) => {
    if (i.type === "expiry") return false;
    if (i.type === "TLSVersion") return false;
    if (i.type === "RSAKeySize") return false;
    if (i.type === "CipherSuite") return false;
    if (i.type === "openSSLError" &&
        i.specific === "CertificateSelfSigned" &&
        policy.allowSelfSigned) return false;
    return true;
  });

  // Re-add expiry severity using current thresholds and current `now`.
  if (daysUntilExpiry < 0) {
    issues.push({ type: "expiry", severity: "expired", expiryDays: daysUntilExpiry });
  } else if (daysUntilExpiry < policy.urgentDays) {
    issues.push({ type: "expiry", severity: "urgent", expiryDays: daysUntilExpiry });
  } else if (daysUntilExpiry < policy.severeDays) {
    issues.push({ type: "expiry", severity: "severe", expiryDays: daysUntilExpiry });
  } else if (daysUntilExpiry <= policy.warningDays) {
    issues.push({ type: "expiry", severity: "warning", expiryDays: daysUntilExpiry });
  }

  // Re-add TLS version check against the current minimum acceptable version.
  const observedTls = row.tls_version;
  const minTls = policy.minTlsVersion ?? "TLSv1.2";
  if (observedTls && tlsVersionRank(observedTls) >= 0 &&
      tlsVersionRank(observedTls) < tlsVersionRank(minTls)) {
    issues.push({
      type: "TLSVersion",
      specific: "oldTLSVersion",
      version: observedTls,
      requiredVersion: minTls,
    });
  }

  // Re-add RSA key size check from the stored bits value. Skip for non-RSA keys.
  const observedBits = Number(row.key_bits);
  const minBits = Number(policy.minRsaKeySize ?? 2048);
  if (row.key_type === "RSA" && Number.isFinite(observedBits) && observedBits > 0 && observedBits < minBits) {
    issues.push({
      type: "RSAKeySize",
      specific: "weakRsaKey",
      bits: observedBits,
      requiredBits: minBits,
    });
  }

  // Re-add cipher-suite check from the stored cipher name.
  const observedCipher = typeof row.cipher_suite === "string" ? row.cipher_suite : null;
  if (observedCipher) {
    const deprecated = Array.isArray(policy.deprecatedCipherSuites)
      ? policy.deprecatedCipherSuites
      : [];
    const upper = observedCipher.toUpperCase();
    for (const flag of deprecated) {
      if (typeof flag === "string" && upper.includes(flag.toUpperCase())) {
        issues.push({
          type: "CipherSuite",
          specific: "deprecatedCipher",
          cipher: observedCipher,
          matched: flag,
        });
        break;
      }
    }
  }

  return {
    ...row,
    days_until_expiry: daysUntilExpiry,
    status: classifyIssues(issues),
    issues,
  };
}

function classifyIssues(issues) {
  if (!Array.isArray(issues) || issues.length === 0) {
    return "compliant";
  }

  const allWarnings = issues.every(isWarningLevelIssue);
  return allWarnings ? "warning" : "non compliant";
}

function isWarningLevelIssue(issue) {
  if (!issue || typeof issue !== "object") return false;
  if (issue.type === "expiry" && issue.severity !== "expired") return true;
  if (issue.type === "SubjectSanIssue" && (issue.specific === "CommonNameMissing" || issue.specific === "SubjectMissing")) {
    return true;
  }
  return false;
}


/**
 * Aggregates scan data from the database to build the dashboard overview.
 * Calculates totals for compliant, warning, and non-compliant certificates.
 * @returns {Promise<Object>} The dashboard summary object.
 */
async function buildSummary(scans) {

  const counts = {
    compliant: 0,
    warning: 0,
    "non compliant": 0
  };
  for (const s of scans) {
    counts[s.status] = (counts[s.status] || 0) + 1;
  }

  return [
    { type: "compliant", number: counts.compliant },
    { type: "warning", number: counts.warning },
    { type: "non compliant", number: counts["non compliant"] }
  ];
}

/**
 * Fetches the latest scans and summary data to build the full dashboard payload.
 * Maps raw database rows to the camelCase JSON format required by the frontend.
 * @returns {Promise<Object>} The complete dashboard state.
 */
async function buildDashboardPayload(userId) {
  const recentScansResult = await query(`
    SELECT * FROM scans
    WHERE organisation_id = $1
    ORDER BY checked_at DESC 
    LIMIT 50
  `, [userId]);


  const policy = await getSettingsForOrganisation(userId);
  const reclassifiedScans = recentScansResult.rows.map(r => reclassifyScan(r, policy));
  // Hide scans whose domain is no longer in the monitored list. This does not permanently remove them,
  // re adding the domain, brings the old scans back.
  const visibleScans = reclassifiedScans.filter(s =>
    matchesMonitoredDomains(s.domain, policy.organisationDomains)
  );
  const summary = await buildSummary(visibleScans);

  // Transform DB rows back to the camelCase format the frontend expects
  const recentScans = visibleScans.map(row => ({
    id: row.id,
    domain: row.domain,
    status: row.status,
    checkedAt: row.checked_at,
    issuer: row.issuer,
    expiresAt: row.expires_at,
    tlsVersion: row.tls_version,
    cipherSuite: row.cipher_suite,
    keyBits: row.key_bits,
    keyType: row.key_type,
    daysUntilExpiry: row.days_until_expiry,
    issues: row.issues || []
  }));


  return {
    generatedAt: metadata.updatedAt,
    summary: summary,
    recentScans: recentScans,
  };
}

// Parse an inclusive start-of-day from a query param. Date-only strings
// (YYYY-MM-DD) are anchored to 00:00:00 UTC; full ISO strings are used as-is.
function parseDayStart(value, fallback) {
  if (!value) return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T00:00:00.000Z`);
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

// Parse an inclusive end-of-day from a query param so the whole "to" day is
// covered by the report period.
function parseDayEnd(value, fallback) {
  if (!value) return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T23:59:59.999Z`);
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Builds the compliance report for an organisation over a date range (R4).
 * Aggregates the append-only scan_history table - there is no row cap, so the
 * totals are accurate across the whole period, unlike the live dashboard view.
 * @param {number} userId - The organisation id.
 * @param {string} fromIso - Inclusive period start (ISO string).
 * @param {string} toIso - Inclusive period end (ISO string).
 * @returns {Promise<Object>} The report payload.
 */
async function buildReportPayload(userId, fromIso, toIso) {
  const policy = await getSettingsForOrganisation(userId);

  // Every observation in the period - used for activity totals and the trend.
  const allInPeriod = await query(`
    SELECT domain, checked_at
    FROM scan_history
    WHERE organisation_id = $1 AND checked_at >= $2 AND checked_at <= $3
  `, [userId, fromIso, toIso]);

  // The latest observation per domain within the period - used for status.
  const latestPerDomain = await query(`
    SELECT DISTINCT ON (domain) *
    FROM scan_history
    WHERE organisation_id = $1 AND checked_at >= $2 AND checked_at <= $3
    ORDER BY domain, checked_at DESC
  `, [userId, fromIso, toIso]);

  // Re-classify each against the current policy and hide domains no longer
  // monitored (mirrors the dashboard's behaviour for consistency).
  const reclassified = latestPerDomain.rows
    .map((row) => reclassifyScan(row, policy))
    .filter((scan) => matchesMonitoredDomains(scan.domain, policy.organisationDomains));

  const summary = await buildSummary(reclassified);

  // Count how many domains exhibit each issue type over the period.
  const issueBreakdown = {};
  for (const scan of reclassified) {
    for (const issue of scan.issues || []) {
      const key = issue?.type || "unknown";
      issueBreakdown[key] = (issueBreakdown[key] || 0) + 1;
    }
  }

  // Observations per calendar day (UTC) to evidence "browsing activity over a
  // period". Also limited to currently-monitored domains.
  const monitoredObservations = allInPeriod.rows.filter((row) =>
    matchesMonitoredDomains(row.domain, policy.organisationDomains)
  );
  const dailyCounts = {};
  for (const row of monitoredObservations) {
    const day = new Date(row.checked_at).toISOString().slice(0, 10);
    dailyCounts[day] = (dailyCounts[day] || 0) + 1;
  }
  const dailyObservations = Object.entries(dailyCounts)
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const domains = reclassified
    .map((row) => ({
      id: row.scan_id,
      domain: row.domain,
      status: row.status,
      checkedAt: row.checked_at,
      issuer: row.issuer,
      expiresAt: row.expires_at,
      tlsVersion: row.tls_version,
      cipherSuite: row.cipher_suite,
      keyBits: row.key_bits,
      keyType: row.key_type,
      daysUntilExpiry: row.days_until_expiry,
      issues: row.issues || [],
    }))
    .sort((a, b) => a.domain.localeCompare(b.domain));

  return {
    generatedAt: new Date().toISOString(),
    period: { from: fromIso, to: toIso },
    totals: {
      observations: monitoredObservations.length,
      distinctDomains: reclassified.length,
    },
    summary,
    issueBreakdown,
    dailyObservations,
    domains,
  };
}

function mergeSettings(update = {}, currentSettings) {
  return {
    ...currentSettings,
    ...update,
    ...state.persistentSettings,
  };
}


// TODO(Integration): Align extension sync contract schema with extension/src/background/service_worker.js
async function applyExtensionScans(body, organisationId) {
  if (!Array.isArray(body.sessionReport?.scans)) {
    return;
  }

  for (const scan of body.sessionReport.scans) {

    const id = scan.id ?? `scan-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const domain = String(scan.domain ?? "unknown.internal");
    const subject = JSON.stringify(scan.subject && typeof scan.subject === "object" ? scan.subject : null);
    const status = String(scan.status ?? "compliant").toLowerCase();
    const checkedAt = scan.checkedAt ?? new Date().toISOString();
    const issuer = scan.issuer ?? "Unknown Issuer";
    const expiresAt = scan.expiresAt ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const tlsVersion = scan.tlsVersion ?? "Unknown TLS";
    const cipherSuite = typeof scan.cipherSuite === "string" ? scan.cipherSuite : null;
    const keyBits = Number.isFinite(Number(scan.keyBits)) ? Number(scan.keyBits) : null;
    const keyType = typeof scan.keyType === "string" ? scan.keyType : null;
    const daysUntilExpiry = Number(scan.daysUntilExpiry) || 0;
    const issues = JSON.stringify(Array.isArray(scan.issues) ? scan.issues : []);

    // Upsert scan results to handle duplicates from multiple sensors
    await query(`
      INSERT INTO scans (organisation_id, id, domain, subject, status, checked_at, issuer, expires_at, tls_version, cipher_suite, key_bits, key_type, days_until_expiry, issues)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      ON CONFLICT (organisation_id, id, domain) DO UPDATE SET
        subject = EXCLUDED.subject,
        status = EXCLUDED.status,
        checked_at = EXCLUDED.checked_at,
        issuer = EXCLUDED.issuer,
        expires_at = EXCLUDED.expires_at,
        tls_version = EXCLUDED.tls_version,
        cipher_suite = EXCLUDED.cipher_suite,
        key_bits = EXCLUDED.key_bits,
        key_type = EXCLUDED.key_type,
        days_until_expiry = EXCLUDED.days_until_expiry,
        issues = EXCLUDED.issues
    `, [organisationId, id, domain, subject, status, checkedAt, issuer, expiresAt, tlsVersion, cipherSuite, keyBits, keyType, daysUntilExpiry, issues]);

    // Append the observation to the history trail (R4). ON CONFLICT keeps this
    // idempotent so a re-synced session report does not double-count activity.
    await query(`
      INSERT INTO scan_history (organisation_id, scan_id, domain, subject, status, checked_at, issuer, expires_at, tls_version, cipher_suite, key_bits, key_type, days_until_expiry, issues)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      ON CONFLICT ON CONSTRAINT uq_scan_history_observation DO NOTHING
    `, [organisationId, id, domain, subject, status, checkedAt, issuer, expiresAt, tlsVersion, cipherSuite, keyBits, keyType, daysUntilExpiry, issues]);
  }
}

const sseClients = new Set();

function notifySseClients() {
  for (const client of sseClients) {
    client.write("event: update\ndata: {}\n\n");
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

    if (request.method === "POST" && routePath === "/auth/enroldevice") {
      const body = await readJsonBody(request);
      const organisationId = Number(body?.organisationId);
      const enrolmentToken = body?.enrolmentToken;
      const hostname = body?.hostname;

      if (!Number.isInteger(organisationId) || !enrolmentToken || !hostname) {
        sendJson(response, 400, {
          error: "organisationId, enrolmentToken, and hostname are required."
        });
        return;
      }

      const enrolTokenHash =
          crypto.createHash('sha256').update(enrolmentToken).digest('hex');
      const currentDate = new Date(Date.now()).toISOString();
      const result = await query(`
        SELECT id
        FROM users
        WHERE id = $1 and enrolment_token_hash = $2 and enrolment_token_expiry > $3
      `, [organisationId, enrolTokenHash, currentDate]);

      if (result.rowCount === 0) {
        sendJson(response, 401, { error: "Authentication failed for enroling device."});
        return;

      }
      const apiKey = await enrolUser(hostname, organisationId);
      sendJson(response, 201, {apiKey: apiKey});
      return;
    }

    if (request.method === "GET" && routePath === "/auth/enroltoken/add") {
      if (!authenticateToken(request)) {
        sendJson(response, 401, { error: "Unauthorised. Please log in." })
        return;
      }


      const organisationId = request.user.userId;
      const enrolmentData = await generateEnrolmentToken(organisationId);
      const enrolmentToken = enrolmentData.enrolmentToken;
      const enrolmentTokenExpiry = enrolmentData.enrolmentTokenExpiry
      sendJson(response, 201, {enrolmentToken, enrolmentTokenExpiry, organisationId});
      return;

    }

    if (request.method === "POST" && routePath === "/auth/enroltoken/revoke") {
      if (!authenticateToken(request)) {
        sendJson(response, 401, { error: "Unauthorised." });
        return;
      }
      const userId = request.user.userId
      await query(
          `UPDATE users
       SET enrolment_token_hash = NULL,
           enrolment_token_expiry = NULL
        WHERE id = $1`,
          [userId]
      );
      sendJson(response, 200, { success: true });
      return;
    }

    if (request.method === "GET" && routePath === "/auth/enroltoken/status") {
      if (!authenticateToken(request)) {
        sendJson(response, 401, { error: "Unauthorised." });
        return;
      }
      const userId = request.user.userId;
      const result = await query(`
            SELECT enrolment_token_expiry FROM users 
            WHERE id = $1`,
          [userId]);

      const expiresAt = result.rows[0]?.enrolment_token_expiry;
      const active = expiresAt && new Date(expiresAt) > new Date();
      sendJson(response, 200, { active, expiresAt });
      return;
    }



    if (request.method === "POST" && routePath === "/auth/enrolremove") {
      const body = await readJsonBody(request);
      if (!authenticateToken(request)) {
        sendJson(response, 401, { error: "Unauthorised. Please log in." })
        return;
      }
      const userId = request.user.userId;
      const deviceId = body?.deviceId;
      if (!Number.isInteger(Number(deviceId))) {
        sendJson(response, 400, {
          error: "Device identifier is not valid."
        });
        return;
      }
      const result = await query(`
        DELETE FROM connected_users
        WHERE id = $1 and organisation_id = $2
      `, [deviceId, userId]);

      if (result.rowCount === 0) {
        sendJson(response, 404, { error: "Device not found." });
        return;
      }

      sendJson(response, 200, { message: "User removed successfully" });
      return;

    }

    // --- PROTECTED ROUTES ---
    if (request.method === "GET" && routePath === "/dashboard") {
      // For Task 2, we protect the dashboard view
      if (!authenticateToken(request)) {
        sendJson(response, 401, { error: "Unauthorised. Please log in." });
        return;
      }
      const userId = request.user.userId;

      const payload = await buildDashboardPayload(userId);
      sendJson(response, 200, payload);
      return;
    }

    if (request.method === "GET" && routePath === "/report") {
      if (!authenticateToken(request)) {
        sendJson(response, 401, { error: "Unauthorised. Please log in." });
        return;
      }
      const userId = request.user.userId;

      const now = Date.now();
      const defaultFrom = new Date(now - 30 * 24 * 60 * 60 * 1000);
      let from = parseDayStart(url.searchParams.get("from"), defaultFrom);
      let to = parseDayEnd(url.searchParams.get("to"), new Date(now));

      if (!from || !to) {
        sendJson(response, 400, { error: "Invalid 'from' or 'to' date." });
        return;
      }
      if (from > to) {
        [from, to] = [to, from];
      }

      const payload = await buildReportPayload(userId, from.toISOString(), to.toISOString());
      sendJson(response, 200, payload);
      return;
    }

    if (request.method === "GET" && routePath === "/devices") {
      if (!authenticateToken(request)) {
        sendJson(response, 401, { error: "Unauthorised. Please log in." })
        return;
      }
      const userId = request.user.userId;
      const allDevices = await getConnectedDevices(userId);

      sendJson(response, 200, {allDevices});
      return;
    }


    if (request.method === "GET" && routePath === "/policy") {
      const authDetails =  await authenticateApiKey(request);
      if (!authDetails) {
        sendJson(response, 401, { error: "Unauthorised to fetch policy." });
        return;
      }
      const organisationId = authDetails.organisation_id;
      const policy = await getSettingsForOrganisation(organisationId);

      sendJson(response, 200, policy);
      return;
    }
    if (request.method === "GET" && routePath === "/settings") {
      if (!authenticateToken(request)) {
        sendJson(response, 401, { error: "Unauthorised. Please log in." });
        return;
      }

      const organisationId = request.user.userId;

      const policy = await getSettingsForOrganisation(organisationId);
      sendJson(response, 200, policy);
      return;
    }

    if (request.method === "PUT" && routePath === "/settings") {
      if (!authenticateToken(request)) {
        sendJson(response, 401, { error: "Unauthorised. Please log in." });
        return;
      }
      const body = await readJsonBody(request);

      if (!body || typeof body !== "object" || Array.isArray(body)) {
        sendJson(response, 400, { error: "Settings payload must be a JSON object." });
        return;
      }

      const organisationId = request.user.userId;

      const settings = await getSettingsForOrganisation(organisationId);

      const mergedSettings = mergeSettings(body, settings);
      // Update policy in database
      await query(`
        INSERT INTO users_policy(organisation_id, policy_config) VALUES ($1, $2)
        ON CONFLICT (organisation_id) DO UPDATE SET
            policy_config = EXCLUDED.policy_config,
            updated_at = CURRENT_TIMESTAMP
      `, [organisationId, mergedSettings]);

      metadata.updatedAt = new Date().toISOString();
      // Tell open dashboards to refetch - with re-classify-on-rea
      notifySseClients();
      sendJson(response, 200, { message: "Settings updated." });
      return;
    }

    if (request.method === "GET" && routePath === "/events") {
      const qToken = url.searchParams.get("token");
      if (qToken) request.headers["authorization"] = `Bearer ${qToken}`;

      if (!authenticateToken(request)) {
        sendJson(response, 401, { error: "Unauthorised." });
        return;
      }

      response.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
        "Access-Control-Allow-Origin": "*",
      });
      response.write(":\n\n");

      sseClients.add(response);
      request.on("close", () => sseClients.delete(response));
      return;
    }

    if (request.method === "PUT" && routePath === "/extension/state") {
      // The extension pushes its latest browser-side state here after saving to
      // chrome.storage.local. The backend mirrors that state for the dashboard.
      const authDetails = await authenticateApiKey(request);
      if (!authDetails) {
        sendJson(response, 401, { error: "User not found in system." });
        return
      }

      const body = await readJsonBody(request);

      if (!body || typeof body !== "object" || Array.isArray(body)) {
        sendJson(response, 400, { error: "Extension sync payload must be a JSON object." });
        return;
      }


      const organisationId = authDetails.organisation_id;
      const hostname = authDetails.hostname;

      await applyExtensionScans(body, organisationId);


      metadata.updatedAt = new Date().toISOString();
      metadata.lastExtensionSyncAt = new Date().toISOString();
  notifySseClients();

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

async function getSettingsForOrganisation(organisationId) {
  const result = await query(`
        SELECT policy_config FROM users_policy
        WHERE organisation_id = $1
      `, [organisationId]);

  if (result.rows.length === 0 ) {
    return mergeSettings({}, DEFAULT_STATE.settings);
  }
  return mergeSettings({}, result.rows[0].policy_config);

}

async function getConnectedDevices(organisationId) {

  const devicesResult = await query(`
    SELECT id, hostname, created_at 
    FROM connected_users
    WHERE organisation_id = $1
  `, [organisationId]);

  return devicesResult.rows;
}

async function generateEnrolmentToken(userId, expiryHours = 72) {
  const enrolmentToken = crypto.randomBytes(32).toString("base64");
  const enrolTokenHash = crypto.createHash('sha256').update(enrolmentToken).digest('hex');
  const enrolmentTokenExpiry = new Date(Date.now() + expiryHours * 3600 * 1000).toISOString();
  await query(`
        UPDATE users
        SET enrolment_token_hash = $1,
            enrolment_token_expiry = $2
        WHERE id = $3
      `, [enrolTokenHash, enrolmentTokenExpiry, userId]);

  return {enrolmentToken, enrolmentTokenExpiry};

}
async function enrolUser(hostname, organisationId) {
  const apiKey = crypto.randomBytes(32).toString("base64");
  const apiHash = crypto.createHash('sha256').update(apiKey).digest('hex')
  const result = await query(
      'INSERT INTO connected_users (organisation_id, api_key_hash, hostname) VALUES ($1, $2, $3)',
      [organisationId, apiHash, hostname]
  );

  return apiKey;
}

async function initializeDatabase() {
  try {
    console.log("Checking database schema...");

    // 2. Ensure enrolment columns exist (for migration of existing tables)
    await query(`
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS enrolment_token_hash TEXT,
        ADD COLUMN IF NOT EXISTS enrolment_token_expiry TIMESTAMP WITH TIME ZONE
    `);

    // 3. Create Scans table (references users)
    await query(`
      CREATE TABLE IF NOT EXISTS scans (
        organisation_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        id TEXT NOT NULL,
        domain TEXT NOT NULL,
        subject JSONB,
        status TEXT NOT NULL,
        checked_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        issuer TEXT,
        expires_at TIMESTAMP WITH TIME ZONE,
        tls_version TEXT,
        cipher_suite TEXT,
        key_bits INTEGER,
        key_type TEXT,
        days_until_expiry INTEGER,
        issues JSONB,
        PRIMARY KEY(organisation_id, id, domain)
      )
    `);

    // Migration for new fields
    await query(`
      ALTER TABLE scans
        ADD COLUMN IF NOT EXISTS cipher_suite TEXT,
        ADD COLUMN IF NOT EXISTS key_bits INTEGER
    `);

    console.log("Database schema (scans) is ready.");


    // 1. Create Users table FIRST since others reference it
    await query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT DEFAULT 'admin',
        enrolment_token_hash TEXT,
        enrolment_token_expiry TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log("Database schema (users) is ready.");



    // 4. Create connected_users table (references users)
    await query(`
      CREATE TABLE IF NOT EXISTS connected_users (
        id SERIAL PRIMARY KEY,
        organisation_id INT NOT NULL,
        CONSTRAINT fk_connected_users_organisation 
            FOREIGN KEY (organisation_id)
            REFERENCES users(id)
            ON DELETE CASCADE,
        api_key_hash TEXT UNIQUE NOT NULL,
        hostname TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log("Database schema (connected_users) is ready.");

    // 5. Create users_policy table (references users)
    await query(`
      CREATE TABLE IF NOT EXISTS users_policy (
          organisation_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          policy_config JSONB NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
    `);

    console.log("Database schema (users_policy) is ready.");

    // 6. Create scan_history table (append-only audit trail of every observation).
    //    Unlike `scans` (which upserts the latest state per cert/domain), this
    //    table keeps one row per observation so compliance can be summarised
    //    "over a period of browsing activity" (Requirement R4). The UNIQUE
    //    constraint makes re-syncs of the same observation idempotent.
    await query(`
      CREATE TABLE IF NOT EXISTS scan_history (
        history_id BIGSERIAL PRIMARY KEY,
        organisation_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        scan_id TEXT NOT NULL,
        domain TEXT NOT NULL,
        subject JSONB,
        status TEXT NOT NULL,
        checked_at TIMESTAMP WITH TIME ZONE,
        issuer TEXT,
        expires_at TIMESTAMP WITH TIME ZONE,
        tls_version TEXT,
        cipher_suite TEXT,
        key_bits INTEGER,
        key_type TEXT,
        days_until_expiry INTEGER,
        issues JSONB,
        observed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT uq_scan_history_observation
            UNIQUE (organisation_id, scan_id, domain, checked_at)
      )
    `);
    await query(`
      CREATE INDEX IF NOT EXISTS idx_scan_history_org_checked
        ON scan_history (organisation_id, checked_at)
    `);

    // Seed history from the current scans snapshot so reports have data
    // immediately on first deploy. Idempotent via the unique constraint.
    // subject/issues are cast to jsonb explicitly: on some existing databases
    // these columns are TEXT, and INSERT...SELECT (unlike parameterised inserts)
    // will not implicitly cast text -> jsonb.
    await query(`
      INSERT INTO scan_history (organisation_id, scan_id, domain, subject, status, checked_at, issuer, expires_at, tls_version, cipher_suite, key_bits, key_type, days_until_expiry, issues)
      SELECT organisation_id, id, domain, subject::jsonb, status, checked_at, issuer, expires_at, tls_version, cipher_suite, key_bits, key_type, days_until_expiry, issues::jsonb
      FROM scans
      ON CONFLICT ON CONSTRAINT uq_scan_history_observation DO NOTHING
    `);

    console.log("Database schema (scan_history) is ready.");

    // // For one time signup of company/organisation for testing
    // await signup("rison@wiseaccess.com", "admin");
    // console.log("Signed up Admin for users.")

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
