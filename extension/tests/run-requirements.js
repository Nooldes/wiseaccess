/**
 * @file run-requirements.js
 * @description Entry point for the WiseAccess requirement verification suite.
 *
 * This runner sequentially executes each R1-R6 test module, aggregates the
 * results, prints a formatted summary to stdout, and exits with code 0 (pass)
 * or code 1 (fail). The exit code is intentional - GitHub Actions interprets
 * a non-zero exit as a failed CI run, blocking a PR from being merged when
 * any requirement check regresses.
 *
 * Design decisions:
 *   - No third-party test libraries (e.g., Jest, Mocha) are used. This keeps
 *     the project zero-dependency and removes any risk of supply-chain attacks
 *     through dev dependencies.
 *   - All test functions are async and awaited sequentially (not in parallel)
 *     to ensure stable, ordered output in the CI log.
 *   - Each test module exports a single named `runRN()` function that returns
 *     a result object: { id: string, passed: boolean, message: string }.
 *
 * Run via: npm test
 */

// Imports
// Each RN module encapsulates the verification logic for a single requirement.
// They are imported as named exports so the runner can call them uniformly.
import { runR1 } from "./r1.test.js";
import { runR2 } from "./r2.test.js";
import { runR3 } from "./r3.test.js";
import { runR4 } from "./r4.test.js";
import { runR5 } from "./r5.test.js";
import { runR6 } from "./r6.test.js";

// Accumulates the result objects returned by each test suite.
// Each entry has the shape: { id: string, passed: boolean, message: string }
const results = [];

// Header
// A visual separator makes the CI log easier to scan when multiple workflows
// run in the same job output.
console.log("=".repeat(60));
console.log(" WiseAccess - Requirement Verification Suite");
console.log("=".repeat(60));

// Test Execution
// Suites are ordered R1 to R6 to match the requirements matrix in the README.
// Each suite is awaited individually so that output lines appear in a
// predictable, sequential order regardless of internal async operations.
const suites = [runR1, runR2, runR3, runR4, runR5, runR6];

for (const suite of suites) {
  // Each call returns { id, passed, message }. We collect all results before
  // printing the summary so that individual test output (if any) prints first,
  // followed by a clean consolidated summary block.
  const result = await suite();
  results.push(result);
}

// Summary Block
console.log("\n" + "=".repeat(60));
console.log(" Summary");
console.log("=".repeat(60));

// Track whether all tests passed. We use a flag rather than .every() so we
// can still iterate the full results array and print each one individually.
let allPassed = true;

for (const { id, passed, message } of results) {
  // PASS / FAIL labels to ensure the output is unambiguous in any
  // terminal, CI log, or plain text environment.
  const label = passed ? "PASS" : "FAIL";
  console.log(`  [${label}] ${id}: ${message}`);

  // Flip the flag on the first failure - do not break early, so all failures
  // are printed and visible in one run rather than requiring repeated reruns.
  if (!passed) allPassed = false;
}

console.log("");

// Exit
// process.exit(0) signals success to the shell and to GitHub Actions.
// process.exit(1) signals failure - the CI job will be marked as failed,
// and any branch protection rules will block the PR from being merged.
if (allPassed) {
  console.log("  All requirement checks passed.");
  process.exit(0);
} else {
  console.log("  One or more requirement checks FAILED. Review the output above.");
  process.exit(1);
}
