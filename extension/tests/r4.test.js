/**
 * @file r4.test.js
 * @description Requirement R4 - Session compliance report.
 *
 * This test verifies that the architecture supports persisting a compliance
 * report across the browser session. A "session compliance report" aggregates
 * the results of all certificate scans performed while the user browses, so
 * they can review their organisation's overall compliance posture from the
 * Report Page without needing to revisit every site individually.
 *
 * At this stage of the project, the verification confirms that:
 *   - The storage key for writing and reading scan results is declared.
 *   - The chrome.storage permission is present in the manifest, without which
 *     the extension cannot write anything to persistent storage.
 *
 * Functional tests for the report aggregation logic will be added when
 * the Report Page component is implemented.
 */

import { REQUIREMENTS, STORAGE_KEYS } from "../src/utils/constants.js";
import { readManifest } from "./_manifest.js";

export async function runR4() {
  const id = REQUIREMENTS.R4;

  try {
    // Check 1: The scan result storage key is declared
    // LAST_SCAN_RESULT is the key the background worker writes to after each
    // certificate inspection. The Report Page reads from this key to display
    // the session summary. If the key is undefined, both the writer and the
    // reader have no agreed-upon location, data would be silently lost.
    if (!STORAGE_KEYS.LAST_SCAN_RESULT) {
      return {
        id,
        passed: false,
        message: "STORAGE_KEYS.LAST_SCAN_RESULT is not defined - session report persistence has no declared storage location.",
      };
    }

    // Check 2: The storage permission is declared in the manifest
    // chrome.storage.local is the persistence mechanism. Without the 'storage'
    // permission, any call to chrome.storage.local.set() will throw a runtime
    // error and the report data will never be written.
    const manifest = readManifest();
    const permissions = manifest.permissions ?? [];
    if (!permissions.includes("storage")) {
      return {
        id,
        passed: false,
        message: "manifest.json is missing 'storage' permission - chrome.storage.local is unavailable for session reporting.",
      };
    }

    return {
      id,
      passed: true,
      message: `Session report storage key ('${STORAGE_KEYS.LAST_SCAN_RESULT}') declared and 'storage' permission confirmed.`,
    };
  } catch (err) {
    return { id, passed: false, message: `Error: ${err.message}` };
  }
}
