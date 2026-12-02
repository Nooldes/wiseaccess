/**
 * @file service_worker.js
 * @description Background worker for native-host certificate capture with local-first persistence.
 *
 * Responsibilities:
 * - Request certificate details from the native messaging host when tabs load.
 * - Persist the latest result and session report in chrome.storage.local before
 *   attempting to mirror that data to the dashboard backend.
 * - Rehydrate stored session data on startup so transient network stalls or
 *   browser restarts do not discard already captured certificate findings.
 */

// TODO(Integration): Refactor to import STORAGE_KEYS, DEFAULT_USER_PREFERENCES, and sync state logic 
// from extension/src/utils/constants.js to ensure a single source of truth across the monorepo.
const STORAGE_KEYS = Object.freeze({
    LAST_SCAN_RESULT: "lastScanResult",
    SESSION_REPORT: "sessionReport",
    USER_PREFERENCES: "userPreferences",
    SYNC_STATUS: "syncStatus"
});

const DEFAULT_USER_PREFERENCES = Object.freeze({
    autoSyncEnabled: true,
    backendBaseUrl: "http://127.0.0.1:5000/api"
});

const DEFAULT_SYNC_STATUS = Object.freeze({
    pending: false,
    lastAttemptAt: null,
    lastSuccessfulSyncAt: null,
    lastError: null,
    lastStatusCode: null
});

const deprecatedHashingAlgorithms = ["md2", "md5", "sha1", "sha-1", "dsa"];
const createdTabsList = new Set();

let activeTabId = null;
let nativePort = null;

function storageGet(keys) {
    return new Promise((resolve) => {
        chrome.storage.local.get(keys, resolve);
    });
}

function storageSet(values) {
    return new Promise((resolve) => {
        chrome.storage.local.set(values, resolve);
    });
}

function normaliseString(value, fallback = "") {
    if (typeof value === "string" && value.trim()) {
        return value.trim();
    }

    return fallback;
}

function normaliseDate(value, fallback = null) {
    if (!value) {
        return fallback;
    }

    const parsed = new Date(value);
    return Number.isNaN(parsed.valueOf()) ? fallback : parsed.toISOString();
}

function normaliseSyncStatus(candidate = {}) {
    return {
        pending: Boolean(candidate.pending),
        lastAttemptAt: normaliseDate(candidate.lastAttemptAt, null),
        lastSuccessfulSyncAt: normaliseDate(candidate.lastSuccessfulSyncAt, null),
        lastError: candidate.lastError ? String(candidate.lastError) : null,
        lastStatusCode: Number.isInteger(candidate.lastStatusCode) ? candidate.lastStatusCode : null
    };
}

function buildEmptySessionReport() {
    return {
        certificates: [],
        summary: buildSummary([]),
        updatedAt: null
    };
}

function buildSummary(certificates) {
    const counts = {
        compliant: 0,
        expiring: 0,
        "non compliant": 0
    };

    for (const certificate of certificates) {
        counts[certificate.status] = (counts[certificate.status] ?? 0) + 1;
    }

    return [
        { type: "compliant", number: counts.compliant },
        { type: "expiring", number: counts.expiring },
        { type: "non compliant", number: counts["non compliant"] }
    ];
}

async function ensureStorageDefaults() {
    const stored = await storageGet([
        STORAGE_KEYS.SESSION_REPORT,
        STORAGE_KEYS.USER_PREFERENCES,
        STORAGE_KEYS.SYNC_STATUS
    ]);

    const nextValues = {};

    if (!stored[STORAGE_KEYS.SESSION_REPORT]) {
        nextValues[STORAGE_KEYS.SESSION_REPORT] = buildEmptySessionReport();
    }

    if (!stored[STORAGE_KEYS.USER_PREFERENCES]) {
        nextValues[STORAGE_KEYS.USER_PREFERENCES] = DEFAULT_USER_PREFERENCES;
    }

    if (!stored[STORAGE_KEYS.SYNC_STATUS]) {
        nextValues[STORAGE_KEYS.SYNC_STATUS] = DEFAULT_SYNC_STATUS;
    }

    if (Object.keys(nextValues).length > 0) {
        await storageSet(nextValues);
    }
}

async function getStoredState() {
    await ensureStorageDefaults();

    const stored = await storageGet([
        STORAGE_KEYS.LAST_SCAN_RESULT,
        STORAGE_KEYS.SESSION_REPORT,
        STORAGE_KEYS.USER_PREFERENCES,
        STORAGE_KEYS.SYNC_STATUS
    ]);

    return {
        lastScanResult: stored[STORAGE_KEYS.LAST_SCAN_RESULT] ?? null,
        sessionReport: stored[STORAGE_KEYS.SESSION_REPORT] ?? buildEmptySessionReport(),
        userPreferences: {
            ...DEFAULT_USER_PREFERENCES,
            ...(stored[STORAGE_KEYS.USER_PREFERENCES] ?? {})
        },
        syncStatus: normaliseSyncStatus(stored[STORAGE_KEYS.SYNC_STATUS] ?? DEFAULT_SYNC_STATUS)
    };
}

function getDomain(url) {
    const urlObj = new URL(url);
    return urlObj.hostname;
}

function checkErrors(cert, signatureAlgorithm) {
    let issues = [];
    issues = deprecatedHash(signatureAlgorithm, issues);
    issues = domainMatch(cert, issues);
    issues = expiryWarnings(cert, issues);
    return issues;
}

function deprecatedHash(hashingAlgorithm, issues) {
    const lowerAlgorithm = normaliseString(hashingAlgorithm, "").toLowerCase();

    for (const algorithm of deprecatedHashingAlgorithms) {
        if (lowerAlgorithm.includes(algorithm)) {
            issues.push({
                type: "deprecatedHashingAlgorithm",
                deprecatedHash: hashingAlgorithm
            });
        }
    }

    return issues;
}

function domainMatch(cert, issues) {
    const san = cert.subjectaltname ?? "";
    const domain = cert.subject?.CN ?? "";
    const matchingName = "DNS:" + domain;

    if (domain && !san.includes(matchingName)) {
        issues.push({
            type: "domainMissing",
            missingDomain: domain
        });
    }

    return issues;
}

function expiryWarnings(cert, issues) {
    const expiryDate = new Date(cert.valid_to);
    const now = new Date();
    const timeDiff = expiryDate - now;
    const numDays = Math.floor(timeDiff / (1000 * 60 * 60 * 24));

    if (numDays < 0) {
        issues.push({
            type: "expiry",
            severity: "expired",
            expiryDays: numDays
        });
    } else if (numDays < 3) {
        issues.push({
            type: "expiry",
            severity: "urgent",
            expiryDays: numDays
        });
    } else if (numDays < 13) {
        issues.push({
            type: "expiry",
            severity: "severe",
            expiryDays: numDays
        });
    } else if (numDays <= 30) {
        issues.push({
            type: "expiry",
            severity: "warning",
            expiryDays: numDays
        });
    }

    return issues;
}

function classifyIssues(issues) {
    if (!Array.isArray(issues) || issues.length === 0) {
        return "compliant";
    }

    const hasExpiryOnly = issues.every((issue) => issue.type === "expiry" && issue.severity !== "expired");
    return hasExpiryOnly ? "expiring" : "non compliant";
}

function buildStoredCertificate(message) {
    const cert = message.cert ?? {};
    const issues = checkErrors(cert, message.signatureAlgorithm);
    const status = classifyIssues(issues);
    const validTo = normaliseDate(cert.valid_to, new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString());
    const now = Date.now();
    const daysUntilExpiry = Math.max(0, Math.ceil((new Date(validTo).getTime() - now) / (1000 * 60 * 60 * 24)));

    return {
        domain: normaliseString(cert.subject?.CN, "unknown"),
        san: normaliseString(cert.subjectaltname, ""),
        fingerprint: normaliseString(cert.fingerprint256, `fingerprint-${Date.now()}`),
        status,
        checkedAt: new Date().toISOString(),
        issuer: normaliseString(cert.issuer?.CN, "Unknown Issuer"),
        expiresAt: validTo,
        tlsVersion: "TLS 1.2",
        daysUntilExpiry,
        issues
    };
}

async function persistCertificate(certificate) {
    const storedState = await getStoredState();
    const existingCertificates = Array.isArray(storedState.sessionReport.certificates)
        ? storedState.sessionReport.certificates
        : [];
    const nextCertificates = [
        certificate,
        ...existingCertificates.filter((entry) => entry.fingerprint !== certificate.fingerprint)
    ].slice(0, 50);
    const nextReport = {
        certificates: nextCertificates,
        summary: buildSummary(nextCertificates),
        updatedAt: certificate.checkedAt
    };

    await storageSet({
        [STORAGE_KEYS.LAST_SCAN_RESULT]: certificate,
        [STORAGE_KEYS.SESSION_REPORT]: nextReport
    });

    return nextReport;
}

async function updateSyncStatus(partialStatus) {
    const storedState = await getStoredState();
    const nextSyncStatus = normaliseSyncStatus({
        ...storedState.syncStatus,
        ...partialStatus
    });

    await storageSet({
        [STORAGE_KEYS.SYNC_STATUS]: nextSyncStatus
    });
}

function mapSessionReportToBackend(report) {
    const scans = Array.isArray(report.certificates)
        ? report.certificates.map((certificate, index) => ({
            id: `native-${index + 1}-${certificate.fingerprint}`,
            domain: certificate.domain,
            status: certificate.status,
            checkedAt: certificate.checkedAt,
            issuer: certificate.issuer,
            expiresAt: certificate.expiresAt,
            tlsVersion: certificate.tlsVersion,
            daysUntilExpiry: certificate.daysUntilExpiry,
            issues: certificate.issues.map((issue) => `${issue.type}:${issue.severity ?? "info"}`)
        }))
        : [];

    return {
        generatedAt: report.updatedAt,
        updatedAt: report.updatedAt,
        scans
    };
}

async function syncStoredSessionReport(reason) {
    const storedState = await getStoredState();

    if (!storedState.userPreferences.autoSyncEnabled) {
        return;
    }

    await updateSyncStatus({
        pending: true,
        lastAttemptAt: new Date().toISOString(),
        lastError: null,
        lastStatusCode: null
    });

    let statusCode = null;

    try {
        const response = await fetch(`${storedState.userPreferences.backendBaseUrl.replace(/\/+$/, "")}/extension/state`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                sessionReport: mapSessionReportToBackend(storedState.sessionReport),
                reason
            })
        });

        statusCode = response.status;
        const responseText = await response.text();

        console.log("API Status Code:", statusCode);
        console.log("API Response:", responseText);

        if (!response.ok) {
            throw new Error(`Backend sync failed with status ${statusCode}: ${responseText}`);
        }

        await updateSyncStatus({
            pending: false,
            lastSuccessfulSyncAt: new Date().toISOString(),
            lastError: null,
            lastStatusCode: statusCode
        });
    } catch (error) {
        console.error("Error syncing session report to backend:", error);

        await updateSyncStatus({
            pending: true,
            lastError: error.message,
            lastStatusCode: statusCode
        });
    }
}

function connectNativeHost() {
    try {
        nativePort = chrome.runtime.connectNative("com.company.tls_agent");
    } catch (error) {
        console.warn("Native host connection could not be established.", error);
        return;
    }

    nativePort.onMessage.addListener(async function (message) {
        const certificate = buildStoredCertificate(message);
        const storedState = await getStoredState();
        const existingFingerprints = new Set(
            (storedState.sessionReport.certificates ?? []).map((entry) => entry.fingerprint)
        );

        if (existingFingerprints.has(certificate.fingerprint)) {
            return;
        }

        await persistCertificate(certificate);
        await syncStoredSessionReport("native-message");
    });

    nativePort.onDisconnect.addListener(function () {
        const error = chrome.runtime.lastError ? chrome.runtime.lastError.message : "No error message provided";
        console.warn("Native host disconnected:", error);
        
        // We set the port to null so the rest of the script knows the connection is dead.
        nativePort = null;
        
        // Attempt to reconnect every 5 seconds until the host is found again.
        setTimeout(connectNativeHost, 5000);
    });
}

function sendUrl(domain) {
    // If the port is null, it means the native host is currently disconnected.
    // We log a warning so developers can see why the scan didn't trigger.
    if (!nativePort) {
        console.warn("Cannot send URL: Native host is not connected.");
        return;
    }

    nativePort.postMessage({ domain });
}

chrome.runtime.onInstalled.addListener(function () {
    void ensureStorageDefaults().then(() => syncStoredSessionReport("install"));
});

chrome.runtime.onStartup.addListener(function () {
    void ensureStorageDefaults().then(() => syncStoredSessionReport("startup"));
});

chrome.tabs.onCreated.addListener(function (tab) {
    activeTabId = tab.id;

    if (tab.url && tab.url.startsWith("http")) {
        sendUrl(getDomain(tab.url));
        return;
    }

    createdTabsList.add(tab.id);
});

chrome.tabs.onActivated.addListener(function (activeInfo) {
    activeTabId = activeInfo.tabId;
});

chrome.tabs.onUpdated.addListener(function (tabId, changeInfo, updatedTab) {
    const hasHttpUrl = Boolean(updatedTab.url && updatedTab.url.startsWith("http"));

    if (createdTabsList.has(tabId)) {
        if (changeInfo.status === "complete" && hasHttpUrl) {
            createdTabsList.delete(tabId);
            sendUrl(getDomain(updatedTab.url));
        }

        return;
    }

    if (tabId === activeTabId && changeInfo.status === "complete" && hasHttpUrl) {
        sendUrl(getDomain(updatedTab.url));
    }
});

void ensureStorageDefaults();
connectNativeHost();
