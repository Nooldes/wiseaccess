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
    // Profile key - must match one of the keys in POLICY_PROFILES on the
    // dashboard (currently "modern", "intermediate", "legacy"). The user-facing
    // label is set in Settings.jsx; this is just the internal identifier.
    policyProfile: "intermediate",
    organisationDomains: [],

    // Expiry ranges, however only warning days is currently the only configurable one. Allowing changes for others
    // possibly in future development.
    warningDays: 30,
    severeDays: 13,
    urgentDays: 3,
    // Allow certificates that chain to themselves (typical for internal PKIs).
    allowSelfSigned: false,
    // Minimum acceptable negotiated TLS version. Values: "TLSv1.2", "TLSv1.3".
    minTlsVersion: "TLSv1.2",
    // Minimum acceptable RSA modulus length in bits.
    minRsaKeySize: 2048,
    // Cipher suite substrings that should be flagged when negotiated.
    deprecatedCipherSuites: ["RC4", "3DES", "DES", "MD5", "NULL", "EXPORT"],
  },
  persistentSettings: {
    // Server-side enforced defaults that overwrite any client-supplied values
    deprecatedHashingAlgorithms: ["md2", "md5", "sha1", "sha-1"],
    maxReportSize: 1,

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
