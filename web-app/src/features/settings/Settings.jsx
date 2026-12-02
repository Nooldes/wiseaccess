/**
 * @file Settings.jsx
 * @description Policy configuration page.
 *
 * Layout:
 *  - Policy Profile selector (Modern / Intermediate / Legacy) - aligns with
 *    Mozilla Server Side TLS guidance. Selecting a profile populates the
 *    fields below, which the admin can then override.
 *  - Policy Rules + Monitored Domains side-by-side.
 *  - Deprecated cipher-suite markers as an editable chip list.
 *  - Preview-only sections (Allowed Issuers, Revocation Requirement) are
 *    visible but disabled; they are part of the planned roadmap once the
 *    sensor exposes the data needed to enforce them.
 *
 * Note: expiry severity buckets (severeDays/urgentDays) and report cadence
 * (maxReportSize) are set server-side as platform defaults rather than per-org
 * knobs, so they are intentionally not exposed in this UI.
 */
import { useState, useEffect } from "react";
import { useAuth } from "../../context/AuthContext";
import "./Settings.css";

// Cipher-suite substrings we ship as defaults; an admin can edit the per-org
// list. Substrings match against the negotiated cipher name reported by the
// agent (e.g. "TLS_RSA_WITH_RC4_128_SHA").
const DEFAULT_DEPRECATED_CIPHERS = ["RC4", "3DES", "DES", "MD5", "NULL", "EXPORT"];

// Three predefined profiles, named to align with Mozilla's Server Side TLS
// configurations. Each profile is just a starting point - every field below
// remains individually editable after selecting one.
const POLICY_PROFILES = {
  modern: {
    label: "High Security",
    description: "TLS 1.3 only, RSA ≥ 4096, strict cipher list. Highest security.",
    settings: {
      warningDays: 30,
      allowSelfSigned: false,
      minTlsVersion: "TLSv1.3",
      minRsaKeySize: 4096,
      deprecatedCipherSuites: DEFAULT_DEPRECATED_CIPHERS,
    },
  },
  intermediate: {
    label: "Medium Security",
    description: "TLS 1.2+, RSA ≥ 2048, broad client support. Recommended default for most organisations.",
    settings: {
      warningDays: 20,
      allowSelfSigned: false,
      minTlsVersion: "TLSv1.2",
      minRsaKeySize: 2048,
      deprecatedCipherSuites: DEFAULT_DEPRECATED_CIPHERS,
    },
  },
  legacy: {
    label: "Legacy Security",
    description: "TLS 1.2+, RSA ≥ 2048, allow internal self-signed certificates.",
    settings: {
      warningDays: 15,
      allowSelfSigned: true,
      minTlsVersion: "TLSv1.2",
      minRsaKeySize: 2048,
      deprecatedCipherSuites: ["RC4", "DES", "NULL", "EXPORT"],
    },
  },
};

function Tooltip({ text }) {
  return (
    <span className="tooltip-wrap">
      <span className="tooltip-icon">?</span>
      <span className="tooltip-bubble">{text}</span>
    </span>
  );
}

// Lightweight regex for the monitored-domain input. Accepts a starting *. for
// wildcards (e.g. *.uq.edu.au).
function isValidDomain(value) {
  if (typeof value !== "string") return false;
  return /^(\*\.)?([a-z0-9-]+\.)+[a-z]{2,}$/i.test(value.trim());
}

// Compare two cipher-marker arrays as sets, for checking if they switch back to a predefined profile
function sameCipherSet(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((v, i) => v === sortedB[i]);
}

// Given the current form values, return the key of the profile they match
// exactly - or null if the admin has diverged from every preset.
function detectMatchingProfile(current) {
  for (const [key, profile] of Object.entries(POLICY_PROFILES)) {
    const p = profile.settings;
    if (
      Number(current.warningDays) === p.warningDays &&
      current.allowSelfSigned === p.allowSelfSigned &&
      current.minTlsVersion === p.minTlsVersion &&
      Number(current.minRsaKeySize) === p.minRsaKeySize &&
      sameCipherSet(current.deprecatedCipherSuites, p.deprecatedCipherSuites)
    ) {
      return key;
    }
  }
  return null;
}

function Settings() {
  const [newDomain, setNewDomain] = useState("");
  const [organisationDomains, setOrganisationDomains] = useState([]);
  const [warningDays, setWarningDays] = useState("30");
  const [allowSelfSigned, setAllowSelfSigned] = useState(false);
  const [minTlsVersion, setMinTlsVersion] = useState("TLSv1.2");
  const [minRsaKeySize, setMinRsaKeySize] = useState("2048");
  const [deprecatedCipherSuites, setDeprecatedCipherSuites] = useState(DEFAULT_DEPRECATED_CIPHERS);
  const [newCipher, setNewCipher] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [domainError, setDomainError] = useState("");

  const { token, logout } = useAuth();

  useEffect(() => {
    async function fetchSettings() {
      try {
        const response = await fetch("/api/settings", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.status === 401) {
          logout();
          return;
        }
        if (!response.ok) {
          throw new Error(`Status ${response.status}`);
        }
        const data = await response.json();
        // policyProfile is derived from values at render time, so we don't
        // need to load it as separate state.
        if (Array.isArray(data.organisationDomains)) setOrganisationDomains(data.organisationDomains);
        if (data.warningDays !== undefined) setWarningDays(String(data.warningDays));
        if (data.allowSelfSigned !== undefined) setAllowSelfSigned(data.allowSelfSigned);
        if (data.minTlsVersion !== undefined) setMinTlsVersion(data.minTlsVersion);
        if (data.minRsaKeySize !== undefined) setMinRsaKeySize(String(data.minRsaKeySize));
        if (Array.isArray(data.deprecatedCipherSuites)) setDeprecatedCipherSuites(data.deprecatedCipherSuites);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    fetchSettings();
  }, [token, logout]);

  // Apply a predefined profile's settings to the form. The "Active" highlight
  // on the cards is computed from the resulting values, so a profile stays
  // highlighted only while every field still matches the preset.
  function applyProfile(profileKey) {
    const profile = POLICY_PROFILES[profileKey];
    if (!profile) return;
    setWarningDays(String(profile.settings.warningDays));
    setAllowSelfSigned(profile.settings.allowSelfSigned);
    setMinTlsVersion(profile.settings.minTlsVersion);
    setMinRsaKeySize(String(profile.settings.minRsaKeySize));
    setDeprecatedCipherSuites([...profile.settings.deprecatedCipherSuites]);
  }

  function addDomain() {
    const candidate = newDomain.trim();
    if (!candidate) return;
    if (!isValidDomain(candidate)) {
      setDomainError("Enter a valid domain (e.g. example.com or *.uq.edu.au).");
      return;
    }
    if (organisationDomains.includes(candidate)) {
      setDomainError("Domain is already in the list.");
      return;
    }
    setOrganisationDomains((prev) => [...prev, candidate]);
    setNewDomain("");
    setDomainError("");
  }

  function removeDomain(domain) {
    setOrganisationDomains((prev) => prev.filter((d) => d !== domain));
  }

  function addCipher() {
    const value = newCipher.trim();
    if (!value) return;
    if (deprecatedCipherSuites.includes(value)) {
      setNewCipher("");
      return;
    }
    setDeprecatedCipherSuites((prev) => [...prev, value]);
    setNewCipher("");
  }

  function removeCipher(cipher) {
    setDeprecatedCipherSuites((prev) => prev.filter((c) => c !== cipher));
  }

  async function handleSave() {
    setMessage(null);
    const toNumber = (value, fallback) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) && value !== "" ? parsed : fallback;
    };

    const currentForm = {
      warningDays,
      allowSelfSigned,
      minTlsVersion,
      minRsaKeySize,
      deprecatedCipherSuites,
    };

    const settings = {
      // Derived label: whichever profile the current values exactly match,
      // or "custom" if the admin has hand-tuned the policy.
      policyProfile: detectMatchingProfile(currentForm) ?? "custom",
      organisationDomains,
      warningDays: toNumber(warningDays, 30),
      allowSelfSigned,
      minTlsVersion,
      minRsaKeySize: Math.max(2048, toNumber(minRsaKeySize, 2048)),
      deprecatedCipherSuites,
    };

    setSaving(true);
    try {
      const response = await fetch("/api/settings", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(settings),
      });
      if (response.status === 401) {
        logout();
        return;
      }
      if (response.ok) {
        setMessage({ type: "success", text: "Settings saved successfully." });
      } else {
        setMessage({ type: "danger", text: "Failed to save settings." });
      }
    } catch (err) {
      console.error(err);
      setMessage({ type: "danger", text: "Error connecting to server." });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="text-center mt-5">Loading settings...</div>;
  }

  return (
    <div className="container-fluid py-4">
      <div className="d-flex align-items-center justify-content-between mb-3">
        <h5 className="fw-bold mb-0">Settings</h5>
      </div>

      {message && (
        <div className={`alert alert-${message.type} py-2 small`} role="alert">
          {message.text}
        </div>
      )}

      {/* --- Policy Profile selector ---------------------------------- */}
      {(() => {
        // Compute the matching profile once for this section's render.
        const activeProfile = detectMatchingProfile({
          warningDays,
          allowSelfSigned,
          minTlsVersion,
          minRsaKeySize,
          deprecatedCipherSuites,
        });
        return (
          <div className="card border p-4 mb-4" style={{ borderRadius: 8 }}>
            <h5 className="fw-bold mb-3">
              Policy Profile
              <Tooltip text="Click a preset to load its values." />
            </h5>
            <div className="row g-3">
              {Object.entries(POLICY_PROFILES).map(([key, profile]) => {
                const active = activeProfile === key;
                return (
                  <div key={key} className="col-12 col-md-4">
                    <button
                      type="button"
                      className={`card w-100 h-100 text-start ${active ? "border-primary" : "border"}`}
                      style={{
                        cursor: "pointer",
                        borderRadius: 8,
                        background: active ? "#eef4ff" : "#fff",
                        borderWidth: active ? 2 : 1,
                      }}
                      onClick={() => applyProfile(key)}
                    >
                      <div className="card-body py-3">
                        <div className="d-flex align-items-center justify-content-between mb-2">
                          <h6 className="fw-bold mb-0">{profile.label}</h6>
                          {active && (
                            <span className="badge bg-primary" style={{ fontSize: 11 }}>
                              Active
                            </span>
                          )}
                        </div>
                        <div className="small text-muted">{profile.description}</div>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      <div className="row g-4">
        {/* --- Policy Rules ----------------------------------------- */}
        <div className="col-md-6 d-flex">
          <div className="card border p-4 w-100 h-100" style={{ borderRadius: 8 }}>
            <h5 className="fw-bold mb-4">Policy Rules</h5>

            <div className="mb-3">
              <label className="form-label fw-semibold small">
                Expiry Warning Threshold (days)
                <Tooltip text="Certificates with an expiry date less than or equal to this many days will be flagged as 'expiring' on the dashboard." />
              </label>
              <input
                type="number"
                className="form-control form-control-sm"
                value={warningDays}
                min={1}
                max={365}
                onChange={(e) => setWarningDays(e.target.value)}
              />
            </div>

            <div className="mb-3">
              <label className="form-label fw-semibold small">
                Minimum TLS Version
                <Tooltip text="Connections negotiated below this version are flagged as non-compliant." />
              </label>
              <select
                className="form-select form-select-sm"
                value={minTlsVersion}
                onChange={(e) => setMinTlsVersion(e.target.value)}
              >
                <option value="TLSv1.2">TLS 1.2</option>
                <option value="TLSv1.3">TLS 1.3</option>
              </select>
            </div>

            <div className="mb-3">
              <label className="form-label fw-semibold small">
                Minimum RSA Key Size
                <Tooltip text="RSA certificates with a modulus shorter than this are flagged. ECDSA certificates are unaffected." />
              </label>
              <select
                className="form-select form-select-sm"
                value={minRsaKeySize}
                onChange={(e) => setMinRsaKeySize(e.target.value)}
              >
                <option value="2048">2048-bit (NIST minimum)</option>
                <option value="3072">3072-bit</option>
                <option value="4096">4096-bit (high-assurance)</option>
              </select>
            </div>

            <div className="mb-1">
              <div className="form-check rounded p-2" style={{ background: "#f8f9fa" }}>
                <input
                  type="checkbox"
                  className="form-check-input"
                  id="allowSelfSigned"
                  checked={allowSelfSigned}
                  onChange={(e) => setAllowSelfSigned(e.target.checked)}
                />
                <label className="form-check-label" htmlFor="allowSelfSigned">
                  Allow self-signed certificates
                  <Tooltip text="When enabled, self-signed leaf certificates are not flagged. Useful for orgs operating a private CA." />
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* --- Monitored Domains ----------------------------------- */}
        <div className="col-md-6 d-flex">
          <div className="card border p-4 w-100 h-100" style={{ borderRadius: 8 }}>
            <div className="d-flex align-items-center justify-content-between mb-4">
              <h5 className="fw-bold mb-0">
                Monitored Domains
                <Tooltip text="The extension only scans certificates for domains matching this list. Use *. as a wildcard prefix for subdomains." />
              </h5>
              <span className="badge rounded-pill bg-secondary" style={{ fontSize: 12 }}>
                {organisationDomains.length}
              </span>
            </div>

            <div className="d-flex gap-2 mb-1">
              <input
                type="text"
                className="form-control form-control-sm"
                placeholder="e.g. github.com or *.uq.edu.au"
                value={newDomain}
                onChange={(e) => {
                  setNewDomain(e.target.value);
                  if (domainError) setDomainError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addDomain();
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={addDomain}
                disabled={!newDomain.trim()}
              >
                Add
              </button>
            </div>
            {domainError && <div className="text-danger small mb-2">{domainError}</div>}

            {organisationDomains.length === 0 ? (
              <p className="text-muted small mb-0 mt-2">No domains configured.</p>
            ) : (
              <div
                style={{
                  maxHeight: "300px",
                  overflowY: "auto",
                  border: "1px solid lightgray",
                  borderRadius: "6px",
                  marginTop: 8,
                }}
              >
                {organisationDomains.map((d, i) => (
                  <div
                    key={d}
                    className="d-flex align-items-center justify-content-between px-3 py-2"
                    style={{
                      fontSize: 13,
                      borderBottom:
                        i < organisationDomains.length - 1 ? "1px solid lightgray" : "none",
                    }}
                  >
                    <span className="small font-monospace">{d}</span>
                    <button
                      type="button"
                      className="btn btn-link btn-sm text-danger p-0"
                      style={{ fontSize: 13, textDecoration: "underline" }}
                      onClick={() => removeDomain(d)}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* --- Deprecated Cipher Suites ----------------------------- */}
        <div className="col-12 d-flex">
          <div className="card border p-4 w-100" style={{ borderRadius: 8 }}>
            <h5 className="fw-bold mb-3">
              Deprecated Cipher Suites
              <Tooltip text="Substrings matched against the negotiated cipher name reported by the sensor. Any match flags the connection as non-compliant. Examples: RC4, 3DES, MD5, AES_128, AES_128_CBC." />
            </h5>

            <div className="d-flex gap-2 mb-3" style={{ maxWidth: 360 }}>
              <input
                type="text"
                className="form-control form-control-sm"
                placeholder="e.g. RC4"
                value={newCipher}
                onChange={(e) => setNewCipher(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCipher();
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={addCipher}
                disabled={!newCipher.trim()}
              >
                Add
              </button>
            </div>

            <div className="d-flex flex-wrap gap-2">
              {deprecatedCipherSuites.length === 0 ? (
                <span className="text-muted small">No deprecated cipher markers configured.</span>
              ) : (
                deprecatedCipherSuites.map((c) => (
                  <span
                    key={c}
                    className="badge bg-light text-dark border d-flex align-items-center"
                    style={{ fontSize: 12, padding: "6px 8px" }}
                  >
                    {c}
                    <button
                      type="button"
                      className="btn-close ms-2"
                      aria-label={`Remove ${c}`}
                      style={{ fontSize: 9 }}
                      onClick={() => removeCipher(c)}
                    />
                  </span>
                ))
              )}
            </div>
          </div>
        </div>

      </div>

      {/* Page-level action bar. Lives outside the cards because saving applies to all. */}
      <div className="d-flex justify-content-start mt-4">
        <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? "Saving..." : "Save"}
        </button>
      </div>
    </div>
  );
}

export default Settings;
