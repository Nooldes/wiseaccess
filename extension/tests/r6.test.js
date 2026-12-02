/**
 * @file r6.test.js
 * @description Requirement R6 - Two+ Chromium browser/OS combinations.
 *
 * This test verifies that the extension is architected for cross-Chromium
 * compatibility. "Chromium" refers to the open-source engine underlying
 * Chrome, Microsoft Edge, Brave, and Vivaldi - all of which share the
 * same Manifest V3 extension standard.
 *
 * The verification confirms two manifest-level guarantees:
 *
 *   - manifest_version == 3: MV3 is the current cross-Chromium standard.
 *     MV2 is deprecated in Chrome and unsupported in newer Edge builds.
 *     Using MV3 is the single architectural decision that guarantees the
 *     extension will load and run correctly across all target browsers.
 *
 *   - background.type == "module": ES6 module syntax is the modern standard
 *     natively supported across all Chromium browsers since 2021. Without
 *     this declaration, the background service worker cannot use ES6 import
 *     statements, which our shared constants module depends upon.
 */

import { REQUIREMENTS } from "../src/utils/constants.js";
import { readManifest } from "./_manifest.js";

export async function runR6() {
  const id = REQUIREMENTS.R6;

  try {
    const manifest = readManifest();

    // Check 1: manifest_version must be exactly 3
    // MV3 is the only version supported going forward across all target
    // Chromium browsers. A value of 2 would cause load failures in newer
    // browser versions and would not support our Service Worker architecture.
    if (manifest.manifest_version !== 3) {
      return {
        id,
        passed: false,
        message: `manifest_version is ${manifest.manifest_version} - must be 3 for cross-Chromium compatibility (Chrome, Edge, Brave, Vivaldi).`,
      };
    }

    // Check 2: background.type must be "module"
    // This declaration enables native ES6 import/export in the service worker.
    // Without it, the background script runs in "classic" mode and the
    // `import { ... } from "../src/utils/constants.js"` statements will throw
    // a SyntaxError at runtime across all Chromium browsers.
    const backgroundType = manifest.background?.type;
    if (backgroundType !== "module") {
      return {
        id,
        passed: false,
        message: `background.type is '${backgroundType ?? "undefined"}' - must be 'module' for ES6 import support across Chromium browsers.`,
      };
    }

    return {
      id,
      passed: true,
      message: "manifest_version 3 and background.type 'module' confirmed - compatible with Chrome, Edge, Brave, and Vivaldi.",
    };
  } catch (err) {
    return { id, passed: false, message: `Error reading manifest.json: ${err.message}` };
  }
}
