/**
 * @file defaultState.js
 * @description Seed data and default configuration for the WiseAccess backend.
 *
 * Responsibilities:
 * - Define a deterministic bootstrap state for dashboard summaries, scan rows,
 *   and operator settings.
 * - Keep the seed data contract aligned with the frontend's expected field
 *   names so later backend replacement does not require UI shape changes.
 * 
 * Data note:
 * These values are illustrative development records intended to make the local
 * dashboard functional before real extension data is synced via
 * PUT /extension/state.
 */
export const DEFAULT_STATE = Object.freeze({
  settings: {
    // The active policy label shown by the dashboard and settings screen.  
    policyProfile: "strict",
    // Minimum accepted TLS version reflected in the policy snapshot card.	
    minimumTlsVersion: "TLS 1.2",
    // Threshold used by the UI to describe near-expiry certificates.
    expiringSoonDays: 30,
    // Seed a small monitored-domain list so the demo settings screen and the
    // dashboard policy snapshot show meaningful values immediately.
    organizationDomains: [
      "wiseaccess.internal",
      "portal.wiseaccess.internal",
      "vpn.wiseaccess.internal"
    ],
	// Optional future-facing preference: this is not required for TLS inspection
	// itself, but could support a later popup or alert flow if that route is chosen.
    notificationsEnabled: true,
    // Refresh interval displayed by the UI and editable from the settings page.	
    autoRefreshSeconds: 60
  },
  // Seed only a small set of representative findings. This keeps the demo
  // readable while still exercising the three dashboard status categories. 
  scans: [
    {
      id: "scan-001",
      domain: "portal.wiseaccess.internal",
      status: "compliant",
      checkedAt: "2026-04-12T07:45:00.000Z",
      issuer: "WiseAccess Internal CA",
      expiresAt: "2026-11-21T00:00:00.000Z",
      tlsVersion: "TLS 1.3",
      daysUntilExpiry: 223,
      issues: []
    },
    {
      id: "scan-002",
      domain: "vpn.wiseaccess.internal",
      status: "compliant",
      checkedAt: "2026-04-12T07:20:00.000Z",
      issuer: "WiseAccess Internal CA",
      expiresAt: "2027-02-04T00:00:00.000Z",
      tlsVersion: "TLS 1.3",
      daysUntilExpiry: 298,
      issues: []
    },
    {
      id: "scan-003",
      domain: "mail.wiseaccess.internal",
      status: "expiring",
      checkedAt: "2026-04-12T06:58:00.000Z",
      issuer: "WiseAccess Internal CA",
      expiresAt: "2026-04-28T00:00:00.000Z",
      tlsVersion: "TLS 1.2",
      daysUntilExpiry: 16,
      issues: ["Certificate expires within 30 days."]
    },
    {
      id: "scan-004",
      domain: "legacy.wiseaccess.internal",
      status: "non compliant",
      checkedAt: "2026-04-12T06:42:00.000Z",
      issuer: "Legacy Gateway CA",
      expiresAt: "2026-07-04T00:00:00.000Z",
      tlsVersion: "TLS 1.1",
      daysUntilExpiry: 83,
      issues: [
        "TLS 1.1 is below the configured minimum.",
        "Certificate signature algorithm must be rotated."
      ]
    },
    {
      id: "scan-005",
      domain: "hr.wiseaccess.internal",
      status: "expiring",
      checkedAt: "2026-04-12T06:15:00.000Z",
      issuer: "WiseAccess Internal CA",
      expiresAt: "2026-05-07T00:00:00.000Z",
      tlsVersion: "TLS 1.2",
      daysUntilExpiry: 25,
      issues: ["Certificate expires within 30 days."]
    },
    {
      id: "scan-006",
      domain: "finance.wiseaccess.internal",
      status: "compliant",
      checkedAt: "2026-04-12T05:56:00.000Z",
      issuer: "WiseAccess Internal CA",
      expiresAt: "2026-10-13T00:00:00.000Z",
      tlsVersion: "TLS 1.3",
      daysUntilExpiry: 184,
      issues: []
    }
  ],
  metadata: {
    // Seeded timestamp used by the dashboard until a settings change or
    // extension sync produces a fresher value.	  
    updatedAt: "2026-04-12T08:00:00.000Z",
    // Remains null until real extension data has been mirrored into the backend.
    // That separation matches the Chrome Extensions storage model used in the
    // broader project: durable state lives in browser storage first, while the
    // backend records when it last received a mirrored snapshot.
    // REF: https://developer.chrome.com/docs/extensions/reference/api/storage	
    lastExtensionSyncAt: null
  }
});
