/**
 * @file r1.test.js
 * @description Requirement R1 - Certificate inspection and policy evaluation.
 *
 * This test verifies the architectural foundation required for TLS certificate inspection.
 * It checks that the manifest declares the two permissions that together enable the full 
 * inspection pipeline:
 *
 * - nativeMessaging: punches a controlled hole through the Chromium sandbox,
 *   allowing the extension to communicate with a local Node.js host process
 *   that performs the raw TLS socket inspection.
 *
 * - webNavigation: allows the background service worker to listen for page
 *   load events and trigger a certificate scan at the correct moment.
 *
 * It also verifies that a background service worker path is declared, since
 * the service worker is the runtime engine that coordinates the inspection
 * pipeline between the content script, popup, and native host.
 */

import { REQUIREMENTS } from "../src/utils/constants.js";
import { readManifest } from "./_manifest.js";

export async function runR1() {
  // Retrieve the canonical R1 identifier from constants for consistent reporting
  const id = REQUIREMENTS.R1;

  try {
    // Read and parse manifest.json from the extension app root.
    // We use a synchronous read here since this is a test runner, not a browser
    // environment, blocking I/O is acceptable and simpler than async alternatives.
    const manifest = readManifest();

    // Extract the permissions array, defaulting to empty if not declared.
    const permissions = manifest.permissions ?? [];

    // Check 1: nativeMessaging permission
    // Without this, the extension cannot communicate with the local Node.js
    // TLS host process. No connection = no certificate inspection possible.
    const hasNativeMessaging = permissions.includes("nativeMessaging");
    if (!hasNativeMessaging) {
      return {
        id,
        passed: false,
        message: "manifest.json is missing 'nativeMessaging' permission - TLS inspection is impossible without it.",
      };
    }

    // Check 2: webNavigation permission
    // This is required for the background service worker to receive tab
    // navigation events and know when to initiate a certificate scan.
    const hasWebNavigation = permissions.includes("webNavigation");
    if (!hasWebNavigation) {
      return {
        id,
        passed: false,
        message: "manifest.json is missing 'webNavigation' permission - the background worker cannot detect page loads.",
      };
    }

    // Check 3: background service worker is declared
    // The service worker is the coordination engine for R1. Without it, there
    // is no background process to receive navigation events or talk to the
    // native host. We verify the path is declared (not that the file exists yet).
    const hasServiceWorker = manifest.background?.service_worker;
    if (!hasServiceWorker) {
      return {
        id,
        passed: false,
        message: "manifest.json is missing 'background.service_worker' - the inspection pipeline has no coordinator.",
      };
    }

    // All three checks passed, the architectural foundation for R1 is in place.
    return {
      id,
      passed: true,
      message: `nativeMessaging, webNavigation, and service_worker ('${hasServiceWorker}') all declared.`,
    };
  } catch (err) {
    // Surface file read or JSON parse errors clearly so the runner can report them.
    return { id, passed: false, message: `Error reading manifest.json: ${err.message}` };
  }
}
