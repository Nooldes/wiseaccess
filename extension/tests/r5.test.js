/**
 * @file r5.test.js
 * @description Requirement R5 - Policy configuration (rules/profiles).
 *
 * This test verifies the architectural foundations for configurable policy
 * rules and profiles. A "policy profile" defines which domains are considered
 * organisation-owned and what TLS version thresholds are acceptable. Users
 * (or administrators) must be able to configure this profile through the
 * Settings page and have it persist across sessions.
 *
 * The verification confirms:
 *   - The policy profile storage key is declared in constants.
 *   - The user preferences storage key is declared (for Settings page config).
 *   - The chrome.storage permission is present in the manifest.
 *
 * Functional tests for profile creation, update, and retrieval will be added
 * when the Settings and Policy Engine components are implemented.
 */

import { REQUIREMENTS, STORAGE_KEYS } from "../src/utils/constants.js";
import { readManifest } from "./_manifest.js";

export async function runR5() {
  const id = REQUIREMENTS.R5;

  try {
    // Check 1: The policy profile storage key is declared
    // POLICY_PROFILE is the key used to persist the active rule-set
    // (domain lists, TLS version thresholds, alert preferences).
    // Without this key, the policy engine has no location to read rules from
    // and would fall back to undefined behaviour on every scan.
    if (!STORAGE_KEYS.POLICY_PROFILE) {
      return {
        id,
        passed: false,
        message: "STORAGE_KEYS.POLICY_PROFILE is not defined - the policy engine has no declared storage location.",
      };
    }

    // Check 2: The user preferences storage key is declared
    // USER_PREFERENCES stores the user's Settings page configuration (e.g.,
    // whether auto-redirect is enabled). Separating this from POLICY_PROFILE
    // ensures user preferences and policy rules can be updated independently.
    if (!STORAGE_KEYS.USER_PREFERENCES) {
      return {
        id,
        passed: false,
        message: "STORAGE_KEYS.USER_PREFERENCES is not defined - user settings cannot be persisted separately from policy profiles.",
      };
    }

    // Check 3: The storage permission is declared in the manifest
    // Both storage keys above depend on chrome.storage.local being available.
    // The 'storage' permission gates access to this API - without it, all
    // read/write operations on profiles and preferences will fail at runtime.
    const manifest = readManifest();
    const permissions = manifest.permissions ?? [];
    if (!permissions.includes("storage")) {
      return {
        id,
        passed: false,
        message: "manifest.json is missing 'storage' permission - policy profiles and user preferences cannot be persisted.",
      };
    }

    return {
      id,
      passed: true,
      message: `Policy profile ('${STORAGE_KEYS.POLICY_PROFILE}'), user preferences ('${STORAGE_KEYS.USER_PREFERENCES}'), and 'storage' permission all confirmed.`,
    };
  } catch (err) {
    return { id, passed: false, message: `Error: ${err.message}` };
  }
}
