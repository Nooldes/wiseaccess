/**
 * @file r2.test.js
 * @description Requirement R2 - Organisation-owned domain filtering.
 *
 * This test verifies the two separate layers of manifest configuration that
 * together allow the extension to intercept and filter traffic across
 * organisation-owned domains:
 *
 * - host_permissions: grants the background service worker the network-level
 *   privilege to access certificate data from any HTTPS domain. Without this,
 *   the extension cannot read TLS information from visited sites.
 *
 * - content_scripts.matches: declares which pages the content script is
 *   injected into. The injection must cover HTTPS traffic broadly so the
 *   content script can display compliance banners on any org domain.
 *
 * Note: The specific list of organisation-owned domains is applied at runtime
 * by the policy engine (R5). These manifest declarations are the prerequisite
 * access layer that the runtime filtering depends upon.
 */

import { REQUIREMENTS } from "../src/utils/constants.js";
import { readManifest } from "./_manifest.js";

export async function runR2() {
  const id = REQUIREMENTS.R2;

  try {
    const manifest = readManifest();

    // Check 1: host_permissions includes a broad HTTPS pattern
    // Manifest V3 requires network-level permissions to be declared separately
    // in host_permissions (not in the permissions array). This is the gateway
    // that allows the background worker to fetch certificate data from any site.
    const hostPermissions = manifest.host_permissions ?? [];
    const hasBroadHostPermission = hostPermissions.some((p) => p.startsWith("https://"));
    if (!hasBroadHostPermission) {
      return {
        id,
        passed: false,
        message: "manifest.json is missing a broad 'https://' host_permission - domain filtering cannot access certificate data.",
      };
    }

    // Check 2: content_scripts.matches includes an HTTPS pattern
    // The content script must be declared to run on HTTPS pages so it can
    // display compliance banners. Without this, the DOM injection layer is
    // absent and users receive no visual feedback about domain compliance.
    const contentScripts = manifest.content_scripts ?? [];
    const hasContentScriptMatch = contentScripts.some((cs) =>
      (cs.matches ?? []).some((m) => m.startsWith("https://"))
    );
    if (!hasContentScriptMatch) {
      return {
        id,
        passed: false,
        message: "manifest.json content_scripts is missing an 'https://' match pattern - the DOM injection layer is not declared.",
      };
    }

    return {
      id,
      passed: true,
      message: "Broad HTTPS host_permission and content_scripts match pattern declared for org domain filtering.",
    };
  } catch (err) {
    return { id, passed: false, message: `Error reading manifest.json: ${err.message}` };
  }
}
