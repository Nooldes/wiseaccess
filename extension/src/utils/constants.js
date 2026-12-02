/**
 * @file constants.js
 * @description Centralised constants module for the WiseAccess TLS Certificate Checker.
 *
 * All shared identifiers, state labels, and UI values used across the extension
 * (background service worker, content script, and popup) are declared here.
 * This prevents hardcoded strings being scattered across the codebase and ensures
 * the entire team references one authoritative source.
 *
 * This file is purely declarative, it contains zero business logic.
 * Consumed via ES6 named imports, enabled by `"type": "module"` in package.json
 * for Node test execution and by `background.type: "module"` in manifest.json
 * for the MV3 service worker runtime.
 */

// Requirement Tags (R1-R6)
// Maps each functional requirement to a canonical string identifier used in
// test runners, log output, and compliance reports.

export const REQUIREMENTS = Object.freeze({
  R1: "R1_CERT_INSPECTION_AND_POLICY_EVAL",   // Certificate inspection and policy evaluation (Policy Engine, Native Host)
  R2: "R2_ORG_DOMAIN_FILTERING",              // Organisation-owned domain filtering (Background SW, Settings)
  R3: "R3_COMPLIANT_NONCOMPLIANT_FLAGGING",   // Compliant/non-compliant flagging with feedback (Popup UI)
  R4: "R4_SESSION_COMPLIANCE_REPORT",         // Session compliance report (Report Page)
  R5: "R5_POLICY_CONFIGURATION",              // Policy configuration - rules/profiles (Settings, Constants)
  R6: "R6_MULTI_CHROMIUM_BROWSER_OS",         // Two+ Chromium browser/OS combinations (MV3 Manifest)
});

// Compliance States
// Represents the possible outcomes of a TLS certificate inspection check.

export const STATE = Object.freeze({
  COMPLIANT: "COMPLIANT",
  NON_COMPLIANT: "NON_COMPLIANT",
  ERROR: "ERROR",
  PENDING: "PENDING",
});

// Native Messaging
// The host name must exactly match the key declared in the native host
// manifest JSON registered with the operating system.

export const NATIVE_HOST_NAME = "com.company.tls_agent";

// Storage Keys
// Keys used with chrome.storage.local to persist user settings and scan
// results across browser sessions.

export const STORAGE_KEYS = Object.freeze({
  POLICY_PROFILE: "policyProfile",       // The active policy rule-set (domains, TLS version thresholds)
  LAST_SCAN_RESULT: "lastScanResult",    // The most recent certificate inspection result for the current session
  USER_PREFERENCES: "userPreferences",  // User-configured options (e.g. notification preferences, auto-redirect)
});

// UI Colours
// Hex codes used by the popup renderer to visually communicate compliance
// state to the user at a glance.

export const UI_COLOURS = Object.freeze({
  COMPLIANT: "#2ecc71",     // Green  - certificate passes policy
  NON_COMPLIANT: "#e74c3c", // Red    - certificate fails policy
  PENDING: "#f39c12",       // Amber  - scan in progress
  ERROR: "#95a5a6",         // Grey   - unable to inspect certificate
});

// Extension Metadata
// NOTE: VERSION must be kept in sync with the "version" field in manifest.json.
// A mismatch between the two will cause inconsistent version reporting in the
// popup UI and compliance logs.

export const EXTENSION = Object.freeze({
  NAME: "WiseAccess TLS Certificate Checker",
  VERSION: "1.0.0", // Keep in sync with manifest.json
});