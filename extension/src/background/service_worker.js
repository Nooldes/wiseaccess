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
    SYNC_STATUS: "syncStatus",
    POLICY: "policy"
});

const DEFAULT_USER_PREFERENCES = Object.freeze({
    autoSyncEnabled: true,
    backendBaseUrl: "http://127.0.0.1:5001/api",
    "organisationId": null,
    "apiKey": null,
    "enrolmentToken": null,
    "hostname":null
});

const DEFAULT_POLICY = Object.freeze({
    policyProfile: "intermediate",
    organisationDomains: [],
    warningDays: 30,
    severeDays: 13,
    urgentDays: 3,
    maxReportSize: 1,
    allowSelfSigned: false,
    minTlsVersion: "TLSv1.2",
    minRsaKeySize: 2048,
    deprecatedCipherSuites: ["RC4", "3DES", "DES", "MD5", "NULL", "EXPORT"],
});

const DEFAULT_SYNC_STATUS = Object.freeze({
    pending: false,
    lastAttemptAt: null,
    lastSuccessfulSyncAt: null,
    lastError: null
});

const createdTabsList = new Set();

let activeTabId = null;
let nativePort = null;
let reportSendRate = 30;
let policyFetchRate = 15;
let deprecatedHashingAlgorithms = ["md2", "md5", "sha1", "sha-1"];



async function storageGet(keys) {
    const result = await chrome.storage.local.get(keys);
    return result;
}

async function storageSet(values) {
    await chrome.storage.local.set(values);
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
        lastError: candidate.lastError ? String(candidate.lastError) : null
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
        warning: 0,
        "non compliant": 0
    };

    for (const certificate of certificates) {
        counts[certificate.status] = (counts[certificate.status] ?? 0) + 1;
    }

    return [
        { type: "compliant", number: counts.compliant },
        { type: "warning", number: counts.warning},
        { type: "non compliant", number: counts["non compliant"] }
    ];
}

async function ensureStorageDefaults() {
    const stored = await storageGet([
        STORAGE_KEYS.SESSION_REPORT,
        STORAGE_KEYS.USER_PREFERENCES,
        STORAGE_KEYS.SYNC_STATUS,
        STORAGE_KEYS.POLICY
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

    if (!stored[STORAGE_KEYS.POLICY]) {

        nextValues[STORAGE_KEYS.POLICY] = DEFAULT_POLICY;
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
        STORAGE_KEYS.SYNC_STATUS,
        STORAGE_KEYS.POLICY
    ]);

    return {
        lastScanResult: stored[STORAGE_KEYS.LAST_SCAN_RESULT] ?? null,
        sessionReport: stored[STORAGE_KEYS.SESSION_REPORT] ?? buildEmptySessionReport(),
        userPreferences: {
            ...DEFAULT_USER_PREFERENCES,
            ...(stored[STORAGE_KEYS.USER_PREFERENCES] ?? {})
        },
        syncStatus: normaliseSyncStatus(stored[STORAGE_KEYS.SYNC_STATUS] ?? DEFAULT_SYNC_STATUS),
        policy: {
            ...DEFAULT_POLICY,
            ...(stored[STORAGE_KEYS.POLICY] ?? {})
        },
    };
}

function getDomain(url) {
    const urlObj = new URL(url);
    return urlObj.hostname;
}

async function checkErrors(message) {
    const cert = message.cert ?? {};
    const signatureAlgorithm = message.signatureAlgorithm;
    const unauthorisedValue = message.unauthorisedValue;
    const originalDomain = message.originalDomain;
    const tlsVersion = message.tlsVersion;
    const cipherSuite = message.cipherSuite;

    // Read policy once so each sub-check doesn't round-trip storage on its own.
    const storedState = await getStoredState();
    const policy = storedState.policy;

    let issues = [];
    issues = deprecatedHash(signatureAlgorithm, issues);
    issues = subjectMatch(cert, issues);
    issues = expiryWarnings(cert, issues, policy);
    issues = tlsVersionCheck(tlsVersion, issues, policy);
    issues = rsaKeySizeCheck(cert, issues, policy);
    issues = cipherSuiteCheck(cipherSuite, issues, policy);
    if (unauthorisedValue !== null && unauthorisedValue !== undefined) {
        issues = openSSLErrors(cert, unauthorisedValue, issues, originalDomain, policy);
    }
    return issues;
}

// Map a TLS version string to a number for comparison against minimum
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

function tlsVersionCheck(tls, issues, policy) {
    if (!tls) {
        return issues;
    }
    const minVersion = policy?.minTlsVersion ?? "TLSv1.2";
    if (tlsVersionRank(tls) < tlsVersionRank(minVersion)) {
        issues.push({
            type: "TLSVersion",
            specific: "oldTLSVersion",
            version: tls,
            requiredVersion: minVersion,
        });
    }
    return issues;
}

function rsaKeySizeCheck(cert, issues, policy) {
    const modulus = cert?.modulus ?? "";
    if (!modulus) { // Not RSA, skip
        return issues;
    }
    const bits = Number(cert?.bits);
    const minBits = Number(policy?.minRsaKeySize ?? 2048);
    if (Number.isFinite(bits) && bits > 0 && bits < minBits) {
        issues.push({
            type: "RSAKeySize",
            specific: "weakRsaKey",
            bits,
            requiredBits: minBits,
        });
    }
    return issues;
}

function cipherSuiteCheck(cipher, issues, policy) {
    if (!cipher || typeof cipher !== "string") {
        return issues;
    }
    const deprecated = Array.isArray(policy?.deprecatedCipherSuites)
        ? policy.deprecatedCipherSuites
        : [];
    const upper = cipher.toUpperCase();
    for (const flag of deprecated) {
        if (typeof flag === "string" && upper.includes(flag.toUpperCase())) {
            issues.push({
                type: "CipherSuite",
                specific: "deprecatedCipher",
                cipher,
                matched: flag,
            });
            return issues;
        }
    }
    return issues;
}
function deprecatedHash(hashingAlgorithm, issues) {
    const lowerAlgorithm = normaliseString(hashingAlgorithm, "").toLowerCase();

    for (const algorithm of deprecatedHashingAlgorithms) {
        if (lowerAlgorithm.includes(algorithm)) {
            issues.push({
                type: "deprecatedHashingAlgorithm",
                deprecatedHash: algorithm.toUpperCase()
            });
        }
    }

    return issues;
}

function openSSLErrors(cert, unauthorisedValue, issues, originalDomain, policy) {
    if (unauthorisedValue === "ERR_TLS_CERT_ALTNAME_INVALID") {
        console.log("The host not matching the one in the certificate");
        issues.push({
            type: "openSSLError",
            specific: "HostnameMismatchInCert",
            originalDomain: originalDomain,
        });

    } else if (unauthorisedValue === "DEPTH_ZERO_SELF_SIGNED_CERT") {
        console.log("Certificate provided is self-signed")
        issues.push({
            type: "openSSLError",
            specific: "CertificateSelfSigned",
        });

    } else if (unauthorisedValue === "SELF_SIGNED_CERT_IN_CHAIN") {
        console.log("Certificate root is untrusted or certificate in chain is self-signed")
        issues.push({
            type: "openSSLError",
            specific: "SelfSignedInChainOrUntrustedRoot",
        });
    }
    return issues;
}


function subjectMatch(cert, issues) {
    const san = cert.subjectaltname ?? "";
    const subject = cert.subject ?? {};
    const cn = cert.subject?.CN ?? "";
    const splitSan = san.split(", ")


    if (splitSan.length === 0) {
        issues.push({
            type: "SubjectSanIssue",
            specific: "SanMissing",
            subject: subject,
            san: splitSan,
        });
    }
    if (!subject || typeof subject !== "object" || Object.keys(subject).length === 0) {
        issues.push({
            type: "SubjectSanIssue",
            specific: "SubjectMissing",
            subject: null,
            san: splitSan,
        });
        return issues;
    }

    if (cn.length === 0 ) {
        issues.push({
            type: "SubjectSanIssue",
            specific: "CommonNameMissing",
            subject: null,
            san: splitSan,
        });
        return issues;
    }

    let subjectInside = false;
    for (const sanString of splitSan) {
        if (("DNS:" + cn) === sanString) {
            subjectInside = true;
        }
    }

    if (!subjectInside) {
        issues.push({
            type: "SubjectSanIssue",
            specific: "CNMissingInSAN",
            subject: subject,
            san: splitSan,
        });
    }

    return issues;
}

function expiryWarnings(cert, issues, policy) {
    const expiryDate = new Date(cert.valid_to);
    const now = new Date();
    const timeDiff = expiryDate - now;
    const numDays = Math.floor(timeDiff / (1000 * 60 * 60 * 24));
    const warningDays = policy.warningDays;
    const severeDays = policy.severeDays;
    const urgentDays = policy.urgentDays;

    if (numDays < 0) {
        issues.push({
            type: "expiry",
            severity: "expired",
            expiryDays: numDays
        });
    } else if (numDays < urgentDays) {
        issues.push({
            type: "expiry",
            severity: "urgent",
            expiryDays: numDays
        });
    } else if (numDays < severeDays) {
        issues.push({
            type: "expiry",
            severity: "severe",
            expiryDays: numDays
        });
    } else if (numDays <= warningDays) {
        issues.push({
            type: "expiry",
            severity: "warning",
            expiryDays: numDays
        });
    }

    return issues;
}


function isWarningLevelIssue(issue) {
    if (!issue || typeof issue !== "object") return false;
    if (issue.type === "expiry" && issue.severity !== "expired") return true;
    if (issue.type === "SubjectSanIssue" && (issue.specific === "CommonNameMissing" || issue.specific === "SubjectMissing")) {
        return true;
    }
    return false;
}

function classifyIssues(issues) {
    if (!Array.isArray(issues) || issues.length === 0) {
        return "compliant";
    }

    const allWarnings = issues.every(isWarningLevelIssue);
    return allWarnings ? "warning" : "non compliant";
}

async function buildStoredCertificate(message) {
    const issues = await checkErrors(message);
    const cert = message.cert ?? {};
    const status = classifyIssues(issues);
    const validTo = normaliseDate(cert.valid_to, new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString());
    const now = Date.now();
    const daysUntilExpiry = Math.max(0, Math.ceil((new Date(validTo).getTime() - now) / (1000 * 60 * 60 * 24)));

    return {
        domain: message.originalDomain,
        subject: cert.subject ?? {},
        san: normaliseString(cert.subjectaltname, ""),
        fingerprint: normaliseString(cert.fingerprint256, `fingerprint-${Date.now()}`),
        status,
        checkedAt: new Date().toISOString(),
        issuer: normaliseString(cert.issuer?.CN, "Unknown Issuer"),
        expiresAt: validTo,
        tlsVersion: message.tlsVersion,
        cipherSuite: message.cipherSuite ?? null,
        keyBits: Number.isFinite(Number(cert?.bits)) ? Number(cert.bits) : null,
        keyType: cert?.modulus ? "RSA" : null,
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
        ...existingCertificates.filter((entry) =>
            !(
                entry.fingerprint === certificate.fingerprint &&
                entry.domain === certificate.domain
            ))];
    const nextReport = {
        certificates: nextCertificates,
        summary: buildSummary(nextCertificates),
        updatedAt: certificate.checkedAt
    };

    await storageSet({
        [STORAGE_KEYS.LAST_SCAN_RESULT]: certificate,
        [STORAGE_KEYS.SESSION_REPORT]: nextReport
    });
    // Commented out batch gate to restore immediate/event-based sync for dashboard responsiveness
    if (nextCertificates.length >= storedState.policy.maxReportSize) { 
        await sendStoredSessionReport("report")
    }
    console.log("The report each time; ", nextReport);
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
            id: certificate.fingerprint,
            domain: certificate.domain,
            subject: certificate.subject,
            status: certificate.status,
            checkedAt: certificate.checkedAt,
            issuer: certificate.issuer,
            expiresAt: certificate.expiresAt,
            tlsVersion: certificate.tlsVersion,
            cipherSuite: certificate.cipherSuite ?? null,
            keyBits: certificate.keyBits ?? null,
            daysUntilExpiry: certificate.daysUntilExpiry,
            issues: certificate.issues ?? []
        }))
        : [];

    return {
        generatedAt: report.updatedAt,
        updatedAt: report.updatedAt,
        scans
    };
}

async function fetchPolicyFromServer() {
    const storedState = await getStoredState();
    const userPreferences = storedState.userPreferences;

    try {
        const response = await fetch(`${userPreferences.backendBaseUrl.replace(/\/+$/, "")}/policy`, {
            method: "GET",
            headers: {
                "x-api-key": storedState.userPreferences.apiKey,
                "x-organisation-id": storedState.userPreferences.organisationId,
                "x-hostname": storedState.userPreferences.hostname
            }
        });

        if (!response.ok) {
            throw new Error(`Request to Web Application failed with status ${response.status}`);
        }

        const result = await response.json();

        return result;
    } catch (err) {
        console.warn("Policy was unable to be fetched.")
        return null;
    }


}

async function sendStoredSessionReport(reason) {
    const storedState = await getStoredState();

    if (!storedState.userPreferences.autoSyncEnabled) {
        return;
    }
    await updateSyncStatus({
        pending: true,
        lastAttemptAt: new Date().toISOString(),
        lastError: null
    });

    try {
        const response = await fetch(`${storedState.userPreferences.backendBaseUrl.replace(/\/+$/, "")}/extension/state`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                "x-api-key": storedState.userPreferences.apiKey,
                "x-organisation-id": storedState.userPreferences.organisationId,
                "x-hostname": storedState.userPreferences.hostname
            },
            body: JSON.stringify({
                sessionReport: mapSessionReportToBackend(storedState.sessionReport),
                reason
            })
        });

        if (!response.ok) {
            console.warn("Unable to send report to server");
            throw new Error(`Backend sync failed with status ${response.status}.`);

        } else if (response.ok) {
            await storageSet({
                [STORAGE_KEYS.SESSION_REPORT]: buildEmptySessionReport()
            });
            await fetchAndStorePolicy();
        }

        await updateSyncStatus({
            pending: false,
            lastSuccessfulSyncAt: new Date().toISOString(),
            lastError: null
        });
    } catch (error) {
        await updateSyncStatus({
            pending: true,
            lastError: error.message
        });
    }
}

async function enrolDevice() {
    const storedState = await getStoredState();
    let userPreferences = storedState.userPreferences;
    try {
        const response = await fetch(`${storedState.userPreferences.backendBaseUrl.replace(/\/+$/, "")}/auth/enroldevice`,{
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                organisationId: userPreferences.organisationId,
                enrolmentToken: userPreferences.enrolmentToken,
                hostname: userPreferences.hostname,
            })
        });

        if (!response.ok) {

            throw new Error(`Request to Web Application failed with status ${response.status}`);

        } else if (response.ok) {
            const data = await response.json()
            const apiKey = data.apiKey ?? null;
            const newUserPreferences = {
                ...userPreferences,
                ...{
                    apiKey: apiKey,
                    enrolmentToken: null
                }
            };

            await storageSet({
                [STORAGE_KEYS.USER_PREFERENCES]: {
                    ...DEFAULT_USER_PREFERENCES,
                    ...newUserPreferences
                },
                [STORAGE_KEYS.LAST_SCAN_RESULT]: [],
                [STORAGE_KEYS.SESSION_REPORT]: buildEmptySessionReport(),
                [STORAGE_KEYS.POLICY]: DEFAULT_POLICY,
            });
            sendToNativeHost({
                user_config: {
                    organisationId: newUserPreferences.organisationId,
                    backendBaseUrl: newUserPreferences.backendBaseUrl,
                    apiKey: newUserPreferences.apiKey,
                    enrolmentToken: newUserPreferences.enrolmentToken,
                }
            });

        }

    } catch (error) {
        console.warn("Device could not be enrolled", error);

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

        if ("certificateData" in message) {
            const fullCertData = message.certificateData;
            const certificate = await buildStoredCertificate(fullCertData);
            const storedState = await getStoredState();

            const existingKeys = new Set(
                (storedState.sessionReport.certificates ?? []).map((entry) =>
                    `${entry.fingerprint}|${entry.domain}`
                )
            );

            if (existingKeys.has(`${certificate.fingerprint}|${certificate.domain}`)) {
                return;
            }

            await persistCertificate(certificate);

        } else if ("userConfig" in message) {
            await storageSet({
                [STORAGE_KEYS.USER_PREFERENCES] : {
                    ...DEFAULT_USER_PREFERENCES,
                    ...message.userConfig
                }

            });
            const storedState = await getStoredState();
            const userConfig = storedState.userPreferences
            if (userConfig.enrolmentToken) {
                await enrolDevice();
                await fetchAndStorePolicy();
            }
            console.log("User config: ", userConfig);
        } else if ("error" in message) {
            console.log("Received error from agent: ", message.error);
        }

    });

    nativePort.onDisconnect.addListener(function () {
        if (chrome.runtime.lastError) {
            console.warn("Native host disconnected.", chrome.runtime.lastError.message);
            nativePort = null;
        }
    });
}

function sendToNativeHost(data) {
    if (!nativePort) {
        connectNativeHost();
    }
    if (!nativePort) {
        console.warn("Cannot send URL: Native host is not connected.");
        return;
    }
    let dataToSend = JSON.stringify({});
    if ("domain" in data) {
        const domain = data.domain;
        const strippedDomain = domain.replace(/^www\./, '')
        dataToSend = { domain: strippedDomain }
    } else if ("user_config" in data) {
        dataToSend = data;
    }
    try {
        nativePort.postMessage(dataToSend);

    } catch (error) {
        console.warn("Post message failed, dropping port.", error.message)
        nativePort = null;
    }

}

async function fetchAndStorePolicy() {
    const policy = await fetchPolicyFromServer()
    if (policy) {

        await storageSet({
            [STORAGE_KEYS.POLICY]: policy
        });
    }
    console.log("What policy was stored exactly: ", policy);

}
chrome.runtime.onInstalled.addListener(async function () {
    await ensureStorageDefaults();
    await fetchAndStorePolicy();

    const storedState = await getStoredState();

    await chrome.alarms.create("sendReport", {
        periodInMinutes: reportSendRate,
    });
    await chrome.alarms.create("fetchPolicy", {
        periodInMinutes: policyFetchRate,
    });
});

chrome.runtime.onStartup.addListener(async function () {

    await ensureStorageDefaults();
    await fetchAndStorePolicy();
    const storedState = await getStoredState();


    if (storedState.sessionReport.certificates.length > 0) {
        await sendStoredSessionReport("report");
    }

    await chrome.alarms.create("sendReport", {
        periodInMinutes: reportSendRate
    });
    await chrome.alarms.create("fetchPolicy", {
        periodInMinutes: policyFetchRate,
    });
});

async function domainCheckWithPolicy(domain) {
    const domainSplit = domain.replace(/^www\./, '').split(".");

    const storedState = await getStoredState();
    const policy = storedState.policy;
    const organisationDomains = policy.organisationDomains

    for (const orgDomain of organisationDomains) {

        const splitOrgDomain = orgDomain.split(".");

        if (splitOrgDomain.length !== domainSplit.length) {
            continue;
        }

        const compareDomains = splitOrgDomain.every((part, index) =>
            part === "*" || domainSplit[index] === splitOrgDomain[index]);
        if (compareDomains) {
            return true;
        }

    }
    return false;

}

chrome.tabs.onCreated.addListener(async function (tab) {
    activeTabId = tab.id;

    if (tab.url && tab.url.startsWith("http")) {
        const domain = getDomain(tab.url)
        if (await domainCheckWithPolicy(domain)) {
            sendToNativeHost({domain: domain});
        }
        return;
    }

    createdTabsList.add(tab.id);
});

chrome.tabs.onActivated.addListener(function (activeInfo) {
    activeTabId = activeInfo.tabId;
});

chrome.tabs.onUpdated.addListener(async function (tabId, changeInfo, updatedTab) {
    const hasHttpUrl = Boolean(updatedTab.url && updatedTab.url.startsWith("http"));

    if (createdTabsList.has(tabId)) {
        if (changeInfo.status === "complete" && hasHttpUrl) {
            createdTabsList.delete(tabId);

            const domain = getDomain(updatedTab.url)

            if (await domainCheckWithPolicy(domain)) {
                sendToNativeHost({domain: domain});

            }
        }

        return;
    }

    if (tabId === activeTabId && changeInfo.status === "complete" && hasHttpUrl) {

        const domain = getDomain(updatedTab.url)

        if (await domainCheckWithPolicy(domain)) {
            sendToNativeHost({domain: domain});

        }

    }
});

chrome.alarms.onAlarm.addListener(async function (alarm) {
    if (alarm.name === "sendReport") {
        const storedState = await getStoredState();
        if (storedState.sessionReport.certificates.length > 0) {
            await sendStoredSessionReport("report");
        }
    } else if (alarm.name === "fetchPolicy") {

        await fetchAndStorePolicy();

    }

});

chrome.idle.setDetectionInterval(180); // Sets time limit to be considered idle

chrome.idle.onStateChanged.addListener(async function (newState) {
    //if idle send session report
    // if changed from locked to active possibly se d reports and fetch new policy/ reset timer
    const storedState = await getStoredState();
    if (newState === "locked") {

    } else if (newState === "active") {
        if (storedState.sessionReport.certificates.length > 0) {
            await sendStoredSessionReport("report");

        }

    } else if (newState === "idle") {
        // Check whether it should be sent when going idle, or when made active again,
        // if (storedState.sessionReport.certificates.length > 0) {
        //     await sendStoredSessionReport("report");
        //
        // }
    }
});

// Listen for messages from the dashboard web app (externally_connectable).
// When the user saves settings, the dashboard sends POLICY_UPDATED and the
// extension immediately re-fetches from the server.
chrome.runtime.onMessageExternal.addListener(async function (message, sender, sendResponse) {
    if (message?.type === "POLICY_UPDATED") {
        await fetchAndStorePolicy();
        sendResponse({ success: true });
    }
});


connectNativeHost();
