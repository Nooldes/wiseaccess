/**
 * @file r3.test.js
 * @description Requirement R3 - Compliant/non-compliant flagging with feedback.
 *
 * Verifies that the constants module defines all required compliance states
 * (COMPLIANT, NON_COMPLIANT, ERROR, PENDING) and that both UI_COLOURS for
 * COMPLIANT and NON_COMPLIANT are defined for visual feedback in the popup.
 */

import { REQUIREMENTS, STATE, UI_COLOURS } from "../src/utils/constants.js";

export async function runR3() {
  const id = REQUIREMENTS.R3;
  try {
    // Check 1: Verify compliance state constants are defined
    // The policy engine and background worker rely on these exact string
    // identifiers to communicate the result of a certificate inspection
    // back to the popup and content scripts.
    const requiredStates = ["COMPLIANT", "NON_COMPLIANT", "ERROR", "PENDING"];
    const missingStates = requiredStates.filter((s) => !STATE[s]);

    if (missingStates.length > 0) {
      return { id, passed: false, message: `STATE is missing: ${missingStates.join(", ")}` };
    }

    // Check 2: Verify UI feedback colours are defined
    // R3 requires actionable visual feedback. We verify that specific hex
    // colours for the pass/fail badges are defined in the constants file
    // so the popup can consistently display the inspection context.
    if (!UI_COLOURS.COMPLIANT || !UI_COLOURS.NON_COMPLIANT) {
      return { id, passed: false, message: "UI_COLOURS is missing COMPLIANT or NON_COMPLIANT hex values." };
    }

    // All structural constants for states and visual feedback are correctly in place.
    return { id, passed: true, message: "All compliance states and UI feedback colours are defined." };
  } catch (err) {
    // Surface any unexpected execution errors
    return { id, passed: false, message: `Error: ${err.message}` };
  }
}
