/**
 * @file _manifest.js
 * @description Shared manifest loader for extension requirement tests.
 *
 * Why this helper exists:
 * The test suite can be invoked from different working directories
 * (for example through root npm scripts or direct node commands).
 * Resolving paths from import.meta.url keeps manifest loading deterministic
 * regardless of shell cwd.
 */

import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";

// Resolve manifest path relative to this file so tests run reliably
// regardless of the shell working directory.
const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const MANIFEST_PATH = resolve(TEST_DIR, "../manifest.json");

export function readManifest() {
  // Keep parsing in one place so all requirement tests share the same loader behaviour.
  return JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
}
