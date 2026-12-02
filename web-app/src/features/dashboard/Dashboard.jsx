/**
 * @file Dashboard.jsx
 * @description Home dashboard view for compliance summary cards.
 *
 * Responsibilities:
 * - Fetch and hold report summary data.
 * - Handle loading and error UI states.
 * - Render a consistent card layout with semantic status colours/icons.
 *
 * Current implementation note:
 * Data is loaded from the backend /api/dashboard endpoint. The response matches
 * the shapes the cards and alerts expect, making the swap from mock data seamless.
 */

import { useEffect, useState } from "react";

import { CheckCircle, XCircle, Bell, ChevronRight, Search, Info, EllipsisVertical, AlertTriangle, ChevronLeft, Calendar } from "lucide-react";

import { useAuth } from "../../context/AuthContext";
import "./Dashboard.css"


// Convert internal status keys into the labels we want to render in the UI.
// Cards use the plural form so the count phrasing reads naturally
// (e.g. "Warnings: 3"), while badges/alerts use the singular form.
function formatStatusLabel(status, { plural = false } = {}) {
  switch (status) {
    case "compliant":
      return "Compliant";
    case "warning":
      return plural ? "Warnings" : "Warning";
    case "non compliant":
      return "Non Compliant";
    default:
      return status;
  }
}

function formatIssue(issue) {

  if (!issue) {
    return null
  };

  if (typeof issue === "string") {
    return issue;
  }

  switch (issue.type) {

    case "expiry": {
      const numDays = issue.expiryDays;
      if (issue.severity === "expired") {
        const expiredString = `Expired ${Math.abs(numDays)} day(s) ago`;
        return expiredString;
      }
      return `Expires in ${numDays ?? '...'} day(s)`
    }

    case "SubjectSanIssue": {
      const allSubjectSanLabels = {
        SanMissing: "Certificate is missing Subject Alternative Name (SAN) field",
        SubjectMissing: "Certificate is missing Subject field",
        CommonNameMissing: "Certificate is missing Common Name (CN) field",
        CNMissingInSAN:
          "Certificate has mismatch between Common Name (CN) and Subject Alternative Name (SAN)"
      };
      return allSubjectSanLabels[issue.specific];
    }

    case "openSSLError": {
      const allOpenSSLLabels = {
        HostnameMismatchInCert: "Hostname does not match certificate",
        CertificateSelfSigned: "Certificate is self-signed",
        SelfSignedInChainOrUntrustedRoot: "Untrusted root or self-signed in chain",
      };
      return allOpenSSLLabels[issue.specific] ?? "TLS chain error";
    }

    case "deprecatedHashingAlgorithm": {
      const hash = issue.deprecatedHash;
      return hash ?
        `Negotiated a deprecated certificate signature algorithm: ${hash}` : "Negotiated a deprecated certificate signature algorithm";
    }

    case "TLSVersion": {
      const tlsVersion = issue.version;
      return tlsVersion ?
        `TLS version below policy: ${tlsVersion}` : "TLS version below policy";
    }

    case "RSAKeySize": {
      const { bits, requiredBits } = issue;
      if (bits && requiredBits) {
        return `RSA key size below policy: ${bits}-bit (minimum ${requiredBits}-bit)`;
      }
      return "RSA key size below policy minimum";
    }

    case "CipherSuite": {
      const { cipher, matched } = issue;
      if (cipher && matched) {
        return `Negotiated a deprecated cipher suite: ${cipher} (matched on ${matched})`;
      }
      return cipher ? `Negotiated a deprecated cipher suite: ${cipher}` : "Negotiated a deprecated cipher suite";
    }

    default:
      return issue.type ?? null;
  }
}

const issueDetails = {
  // Expiry (special case - dynamic strings)
  "Certificate is expired or expiring soon": {
    explanation:
      "Certificates are only valid between their notBefore and notAfter dates. Once expired, clients should reject the certificate.",
    fix:
      "Renew or reissue the certificate before expiry (notAfter), then deploy the new certificate and full intermediate chain.",
    standard: "RFC 5280 §4.1.2.5, RFC 5280 §6.1.3, CA/B Forum BR §6.3.2",
    link: "https://datatracker.ietf.org/doc/html/rfc5280#section-4.1.2.5"
  },

  // Subject / SAN group
  "Certificate is missing Subject Alternative Name (SAN) field": {
    explanation:
      "Modern TLS identity is expected to be in the subjectAltName extension. Common Name should not be relied on.",
    fix:
      "Reissue the certificate with the correct domain or IP address in the SAN field.",
    standard: "CA/B Forum BR §7.1.2.7.12, RFC 5280 §4.2.1.6, RFC 9525 §4.1",
    link: "https://cabforum.org/working-groups/server/baseline-requirements/requirements/"
  },

  "Certificate is missing Subject field": {
    explanation:
      "An empty Subject is allowed only when the subject identity is provided through subjectAltName, with the SAN marked critical.",
    fix:
      "Ensure the certificate has a valid SAN. Do not treat this as an error if SAN is present and valid.",
    standard: "RFC 5280 §4.1.2.6, RFC 5280 §4.2.1.6",
    link: "https://datatracker.ietf.org/doc/html/rfc5280#section-4.2.1.6"
  },

  "Certificate is missing Common Name (CN) field": {
    explanation:
      "This is normally acceptable. Modern TLS clients should verify the service identity using SAN, not Common Name.",
    fix:
      "No change needed if the SAN contains the correct hostname or IP address.",
    standard: "RFC 9525 §2, RFC 9110 §4.3.4",
    link: "https://datatracker.ietf.org/doc/html/rfc9525#section-2"
  },

  "Certificate has mismatch between Common Name (CN) and Subject Alternative Name (SAN)": {
    explanation:
      "Common Name is not recommended for use. If present in a public TLS certificate, it should be derived from a SAN value.",
    fix:
      "Remove the CN, or set it to one of the SAN names. Make sure the actual domain users visit is listed in SAN.",
    standard: "CA/B Forum BR §7.1.2.7.2–7.1.2.7.4, RFC 9525",
    link: "https://cabforum.org/working-groups/server/baseline-requirements/requirements/"
  },

  // OpenSSL / TLS errors
  "Hostname does not match certificate": {
    explanation:
      "The hostname or IP address being accessed does not match the identity presented in the certificate.",
    fix:
      "Reissue the certificate with the requested hostname or IP address in the SAN field. Also check that SNI is set correctly.",
    standard: "RFC 9110 §4.3.4, RFC 9525 §6.3 and §6.6",
    link: "https://datatracker.ietf.org/doc/html/rfc9110#section-4.3.4"
  },

  "Certificate is self-signed": {
    explanation:
      "The certificate is signed by itself. This is trusted only if the client explicitly has it, or its root, configured as a trust anchor.",
    fix:
      "Use a publicly trusted CA certificate, or distribute the private root CA certificate to all managed clients.",
    standard: "RFC 5280 §6.1.1, RFC 9110 §4.3.4",
    link: "https://datatracker.ietf.org/doc/html/rfc5280#section-6.1.1"
  },

  "Untrusted root or self-signed in chain": {
    explanation:
      "The certificate chain cannot be built to a trusted root certificate.",
    fix:
      "Install the correct intermediate certificates on the server, or use a certificate issued by a CA trusted by the client.",
    standard: "RFC 5280 §6.1, RFC 9110 §4.3.4",
    link: "https://datatracker.ietf.org/doc/html/rfc5280#section-6.1"
  },

  "Negotiated a deprecated certificate signature algorithm": {
    explanation:
      "Algorithms such as MD5 and SHA-1 are deprecated for digital signatures because collision attacks can undermine trust.",
    fix:
      "Reissue the certificate using a modern signature algorithm, usually SHA-256 or stronger.",
    standard: "RFC 9155, RFC 6151, NIST SP 800-131A / SHA-1 transition guidance",
    link: "https://www.rfc-editor.org/rfc/rfc9155.html"
  },

  "TLS version below policy": {
    explanation:
      "Using outdated TLS protocol versions (such as TLS 1.0 or TLS 1.1), are no longer considered secure due to known cryptographic weaknesses and lack of modern cipher support.",
    fix:
      "Upgrade the server configuration to support TLS 1.2 or TLS 1.3 only, and disable legacy protocol versions.",
    standard: "RFC 8996 (Deprecating TLS 1.0 and TLS 1.1), RFC 8446 (TLS 1.3), NIST SP 800-52 Rev.2",
    link: "https://www.rfc-editor.org/rfc/rfc8996.html"
  },

  "RSA key size below policy": {
    explanation:
      "RSA keys shorter than the configured minimum (typically 2048 bits) no longer meet recognised cryptographic strength guidelines. Shorter keys are vulnerable to factorisation attacks over time.",
    fix:
      "Reissue the certificate using an RSA key of at least 2048 bits (3072 or 4096 for higher-assurance contexts), or migrate to an ECDSA key.",
    standard: "NIST SP 800-131A Rev.2, NIST SP 800-57 Part 1 Rev.5, CA/B Forum BR §6.1.5",
    link: "https://csrc.nist.gov/pubs/sp/800/131/a/r2/final"
  },

  "Negotiated a deprecated cipher suite": {
    explanation:
      "The negotiated cipher suite includes algorithms (RC4, 3DES, DES, MD5, EXPORT-grade, NULL encryption) that have known vulnerabilities or insufficient strength under modern cryptanalysis.",
    fix:
      "Disable deprecated cipher suites on the server. Configure only AEAD suites (e.g. AES-GCM, ChaCha20-Poly1305) and prefer TLS 1.3.",
    standard: "RFC 7465 (RC4 prohibition), RFC 8996, Mozilla Server Side TLS (Modern/Intermediate)",
    link: "https://wiki.mozilla.org/Security/Server_Side_TLS"
  }
};


const WARNING_ISSUE_STRINGS = new Set([
  "Certificate is missing Subject field",
  "Certificate is missing Common Name (CN) field",
]);

function isWarningIssueString(issue) {
  if (typeof issue !== "string") return false;
  if (WARNING_ISSUE_STRINGS.has(issue)) return true;
  const lower = issue.toLowerCase();
  if (lower.startsWith("expires in ")) return true;
  if (lower.includes("missing subject field")) return true;
  if (lower.includes("missing common name")) return true;
  if (lower.includes("missing cn")) return true;
  return false;
}

// Inspect a raw issue (either the object the extension emits, or a string
// from older stored data) and decide if it's a warning-level finding.
function isWarningIssue(rawIssue) {
  if (rawIssue && typeof rawIssue === "object") {
    if (rawIssue.type === "expiry" && rawIssue.severity !== "expired") return true;
    if (
      rawIssue.type === "SubjectSanIssue" &&
      (rawIssue.specific === "CommonNameMissing" || rawIssue.specific === "SubjectMissing")
    ) {
      return true;
    }
    return false;
  }
  if (typeof rawIssue === "string") return isWarningIssueString(rawIssue);
  return false;
}

function IssueRecommend({ issues }) {

  const getDetails = (issue) => {
    if (issueDetails[issue]) return issueDetails[issue];
    if (issue.startsWith("Expired") || issue.startsWith("Expires in"))
      return issueDetails["Certificate is expired or expiring soon"];
    if (issue.startsWith("Negotiated a deprecated certificate signature algorithm")) {
      return issueDetails["Negotiated a deprecated certificate signature algorithm"];
    }
    if (issue.startsWith("TLS version below policy")) {
      return issueDetails["TLS version below policy"];
    }
    if (issue.startsWith("RSA key size below policy")) {
      return issueDetails["RSA key size below policy"];
    }
    if (issue.startsWith("Negotiated a deprecated cipher suite")) {
      return issueDetails["Negotiated a deprecated cipher suite"];
    }
    return null;
  };

  return (
    <div className="d-flex flex-column gap-2">
      {issues.map((issue, index) => {
        const variant = isWarningIssueString(issue) ? "warning" : "danger";
        return (
          <details key={index} className={`rounded border border-${variant}-subtle overflow-hidden`}>
            <summary
              className={`issueSummary bg-${variant}-subtle text-${variant}-emphasis`}
              style={{ fontSize: 14, fontWeight: 500, padding: "4px 6px" }}
            >
              {issue}
            </summary>
            {getDetails(issue) && (
              <div className="Recommendation" style={{ fontSize: 14, padding: "4px 6px" }}>
                <p><strong>Why this matters</strong><br />{getDetails(issue).explanation}</p>
                <p><strong>Recommended Fix</strong><br />{getDetails(issue).fix}</p>
                <p><strong>Relevant Standard</strong><br />{getDetails(issue).standard}</p>
                <p>
                  <strong>Reference</strong><br />{" "}
                  <a
                    href={getDetails(issue).link}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Link
                  </a>
                </p>
              </div>
            )}

          </details>
        );
      })}
    </div>
  );
}

//A component that handles the issue column of the certificate table.
function CellIssue({ issues, status }) {
  if (!issues || issues.length === 0) {
    return <span className="text-muted">-</span>
  }

  // Compact colour-coded count pill. Hover reveals the full list via the
  // styled tooltip below.
  const badgeVariant = (() => {
    if (status === "non compliant") return "issue-badge-danger";
    if (status === "expiring" || status === "warning") return "issue-badge-warning";
    return "issue-badge-default";
  })();

  return (
    <div className="issue-cell">
      <span className={`issue-badge ${badgeVariant}`}>{issues.length}</span>
      <div className="issue-tooltip">
        <div className="issue-tooltip-title">
          {issues.length} issue{issues.length > 1 ? "s" : ""} found
        </div>
        {issues.map((issue, index) => (
          <div key={index} className="issue-tooltip-item">{issue}</div>
        ))}
      </div>
    </div>
  )
}

const tableWidths = {
  domain: "37%",
  status: "20%",
  issue: "16%",
  lastChecked: "20%",
  options: "5%"
}

function Dashboard() {
  const [report, setReport] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [certificates, setCertificates] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [certificatesPerPage] = useState(7);
  const [selectedCard, setSelectedCard] = useState(null);
  // Time-window filter on the `checkedAt` field. "all" means no filter.
  const [dateFilter, setDateFilter] = useState("all");
  const { token, logout } = useAuth();

  useEffect(() => {
    async function fetchDashboard() {
      try {
        const response = await fetch("/api/dashboard", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.status === 401) {
          logout();
          return;
        }
        if (!response.ok) throw new Error();
        const data = await response.json();
        setReport(data.summary ?? []);

        const flagged = (data.recentScans ?? []).filter(
          (s) => s.status === "non compliant" || s.status === "warning"
        );
        const ordered = [
          ...flagged.filter((s) => s.status === "non compliant"),
          ...flagged.filter((s) => s.status === "warning"),
        ];
        setAlerts(
          (ordered ?? []).slice(0, 7).map((scan) => {
            const rawIssues = Array.isArray(scan.issues) ? scan.issues : [];
            const sorted = [...rawIssues].sort((a, b) =>
              Number(isWarningIssue(a)) - Number(isWarningIssue(b))
            );
            const formattedAll = sorted.map(formatIssue).filter(Boolean);
            const top = formattedAll[0];
            return {
              domain: scan.domain,
              type: scan.status,
              description: top ?? `Expires in ${scan.daysUntilExpiry} days`,
              moreCount: Math.max(0, formattedAll.length - 1),
              allIssues: formattedAll,
            };
          })
        );
        setCertificates(
          (data.recentScans ?? []).map((scan) => {
            const rawIssues = Array.isArray(scan.issues) ? scan.issues : [];
            // Sort raw issues so warning level ones go to the bottom
            const sorted = [...rawIssues].sort((a, b) =>
              Number(isWarningIssue(a)) - Number(isWarningIssue(b))
            );
            return {
              ...scan,
              issues: sorted.map(formatIssue).filter(Boolean),
            };
          })
        );
      } catch (err) {
        console.error(err);
        setError("Failed to load dashboard data");
      } finally {
        setLoading(false);
      }
    }

    fetchDashboard();

    // Updates and filtering/paginating data
    const es = new EventSource(`/api/events?token=${token}`);
    es.addEventListener("update", fetchDashboard);
    es.onerror = () => es.close();
    return () => es.close();
  }, [token, logout]);

  // Convert the dateFilter dropdown selection into a max-age in ms.
  const DATE_FILTER_RANGES = {
    "24h": 24 * 60 * 60 * 1000,
    "7d": 7 * 24 * 60 * 60 * 1000,
    "30d": 30 * 24 * 60 * 60 * 1000,
  };
  const dateFilterMaxAgeMs = DATE_FILTER_RANGES[dateFilter] ?? Infinity;
  const now = Date.now();

  const filteredCertificates = certificates.filter(
    (cert) =>
      (filter === null || cert.status === filter) &&
      cert.domain.toLowerCase().includes(search.toLowerCase()) &&
      (dateFilter === "all" ||
        (cert.checkedAt && now - new Date(cert.checkedAt).getTime() <= dateFilterMaxAgeMs))
  );
  const indexOfLastCertificate = currentPage * certificatesPerPage;
  const indexOfFirstCertificate = indexOfLastCertificate - certificatesPerPage;
  const currentCertificates = filteredCertificates.slice(
    indexOfFirstCertificate,
    indexOfLastCertificate
  );

  function formatTimeAgo(date) {
    const ms = Date.now() - date
    const seconds = Math.round(ms / 1000);
    const minutes = Math.round(seconds / 60);
    const hours = Math.round(minutes / 60);
    const days = Math.round(hours / 24);
    const months = Math.round(days / 30);
    const years = Math.round(months / 12);

    if (minutes < 60) {
      return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
    }
    if (hours < 24) {
      return `${Math.round(hours)} hour${Math.round(hours) === 1 ? "" : "s"} ago`;
    }
    if (days < 30) {
      return `${days} day${days === 1 ? "" : "s"} ago`;
    }
    if (months < 12) {
      return `${months} month${months === 1 ? "" : "s"} ago`;
    }

    return `${years} year${years === 1 ? "" : "s"} ago`;
  }


  const getStyles = (type, iconSize = 30) => {
    switch (type) {
      case "compliant":
        return { color: "success", icon: <CheckCircle size={iconSize} />, bg: "#d1e7dd" };
      case "warning":
        return { color: "warning", icon: <AlertTriangle size={iconSize} />, bg: "#fff3cd" };
      case "non compliant":
        return { color: "danger", icon: <XCircle size={iconSize} />, bg: "#f8d7da" };
      default:
        return { color: "secondary", icon: null };
    }
  };

  if (loading) {
    return <div className="text-center mt-5">Loading dashboard...</div>;
  }

  if (error) {
    return <div className="text-center text-danger mt-5">{error}</div>;
  }

  return (
    <div className="container-fluid py-4">
      <div className="row">

        { /* Alerts Column */}
        <div className="col-md-3 border-end pe-3">
          <h2 className="mb-3 border-bottom">
            <Bell size={36} style={{ marginBottom: 5, marginRight: 5 }} />
            <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 100 }}>
              Alerts
            </span>
          </h2>
          <div className="d-flex flex-column gap-2" >
            {alerts.map((alert, index) => {

              const { color, icon } = getStyles(alert.type, 20);
              return (
                <div
                  key={index}
                  className={`card bg-${color} bg-opacity-10 border-0 mb-1 alert-card
                   ${selectedCard?.domain === alert.domain ? "active-alert-card" : ""}`}
                  style={{ cursor: "pointer" }}
                  onClick={() => setSelectedCard(certificates.find(c => c.domain === alert.domain))}
                >
                  <div className="card-body py-2 px-3">
                    <div className="d-flex align-items-center gap-2 mb-1">
                      <div className={`text-${color} flex-shrink-0`}>
                        {icon}
                      </div>
                      <div className="fw-semibold alert-domain" title={alert.domain}>
                        {alert.domain}
                      </div>
                    </div>
                    <div className="d-flex align-items-center gap-2">
                      <div
                        className="text-muted alert-description flex-grow-1"
                        title={alert.allIssues?.join("\n") ?? alert.description}
                      >
                        {alert.description}
                      </div>
                      {alert.moreCount > 0 && (
                        <span
                          className={`more-badge more-badge-${color} flex-shrink-0`}
                          title={alert.allIssues?.slice(1).join("\n")}
                        >
                          +{alert.moreCount}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="col-md-8 ps-3 d-flex flex-column" style={{ height: 'calc(100vh - 5rem)' }}>
          <h1 className="g-6" style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 50 }}>Dashboard</h1>
          { /* Report Data/Summary Cards */}
          <div className="row g-3">
            {report.map((item, index) => {
              const { color, icon } = getStyles(item.type);
              return (
                <div className="col-12 col-md-4 " key={index}>
                  <div className={`card border-${color} bg-${color} bg-opacity-10 shadow-sm h-100 status-card
                    ${filter === item.type ? "active-summary-card" : ""}`}
                    onClick={() => { setFilter(filter === item.type ? null : item.type); setCurrentPage(1); }}
                  >
                    <div className="card-body d-flex align-items-center justify-content-between py-3">
                      <div className="d-flex align-items-center gap-3">
                        <div className={`text-${color} flex-shrink-0`}>{icon}</div>
                        <div className="d-flex flex-column justify-content-center">
                          <h6 className="text-uppercase mb-1">{item.type}</h6>
                          <h2 className={`text-${color} mb-0`}>{item.number}</h2>
                        </div>
                      </div>
                      <ChevronRight size={20} className="ms-auto" />
                    </div>

                  </div>
                </div>
              );
            })}
            <div className="w-100">

              {/* Search Row + Date Filter */}
              <div className="row mb-2 g-2">
                <div className="col-md-8">
                  <div style={{ position: "relative" }}>
                    <Search
                      size={20}
                      style={{
                        position: "absolute",
                        left: "7px",
                        marginTop: "9px",
                      }}
                    />
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Search domain..."
                      value={search}
                      onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                      style={{ paddingLeft: "35px" }}
                    />
                  </div>
                </div>
                <div className="col-md-4">
                  <div className="date-filter">
                    <Calendar size={16} className="date-filter-icon" />
                    <select
                      className="form-select date-filter-select"
                      value={dateFilter}
                      onChange={(e) => { setDateFilter(e.target.value); setCurrentPage(1); }}
                      aria-label="Filter by last visited"
                    >
                      <option value="all">Last visited: Any</option>
                      <option value="24h">Last visited: 24 Hours</option>
                      <option value="7d">Last visited: 7 Days</option>
                      <option value="30d">Last visited: 30 Days</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Certificate Table */}
            <div className="card shadow-sm" style={{ overflow: "visible" }}>
              <div className="table-responsive" style={{ overflow: "visible" }}>
                <table className="table table-hover mb-0" style={{ tableLayout: "fixed", overflow: "visible" }}>
                  <thead className="table-light">
                    <tr style={{ fontFamily: "Poppins, sans-serif", fontSize: "16" }}>
                      <th style={{ width: tableWidths.domain }}>Domain</th>
                      <th style={{ width: tableWidths.status }}>Status</th>
                      <th style={{ width: tableWidths.issue }}># Issues</th>
                      <th style={{ width: tableWidths.lastChecked }}>Last Checked</th>
                      <th className="Options" style={{ width: tableWidths.options }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentCertificates.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="text-center text-muted py-3">
                          No certificates found.
                        </td>
                      </tr>
                    ) : (currentCertificates.map((certificate) => {
                      const { color } = getStyles(certificate.status);
                      return (
                        <tr
                          key={certificate.domain}
                          style={{ cursor: "pointer", verticalAlign: "middle" }}
                          onClick={() => setSelectedCard(certificate)}
                        >
                          <td
                            className="cell-domain py-3"
                            style={{ fontFamily: "Poppins, sans-serif", fontSize: 14 }}
                            title={certificate.domain}
                          >
                            {certificate.domain}
                          </td>
                          <td className="cell-status">
                            <span
                              className={
                                color === "warning"
                                  ? "badge rounded-pill bg-warning-subtle border border-warning text-warning-soft"
                                  : `badge rounded-pill bg-${color} bg-opacity-10 border border-${color} text-${color}`
                              }
                              style={{ fontFamily: "Roboto, sans-serif", fontSize: 14, whiteSpace: "nowrap" }}
                            >
                              {formatStatusLabel(certificate.status)}
                            </span>
                          </td>
                          <td>
                            <CellIssue issues={certificate.issues} status={certificate.status} />
                          </td>
                          <td className="cell-last-checked">
                            {formatTimeAgo(new Date(certificate.checkedAt))}
                          </td>
                          <td>
                            <EllipsisVertical size={20} />
                          </td>
                        </tr>
                      )
                    })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <div className="mt-auto pt-3">
            <Pagination
              certificatesPerPage={certificatesPerPage}
              totalCertificates={filteredCertificates.length}
              setCurrentPage={setCurrentPage}
              currentPage={currentPage}
            />
          </div>

        </div>


      </div>
      {/* Certificate Detail Modal */}
      {selectedCard && (
        <div
          className="modal d-block"
          style={{ backgroundColor: "rgba(0,0,0,0.5)" }}
          onClick={() => setSelectedCard(null)}
        >
          <div
            className="modal-dialog modal-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-content">

              {/*Header*/}
              <div
                className="modal-header d-flex align-items-start justify-content-between"
                style={{ backgroundColor: "#F5F6F6" }}

              >
                <div>
                  <h5 className="modal-title fw-bold">{selectedCard.domain}</h5>
                  <small className={"text-muted"}>
                    Last checked: {new Date(selectedCard.checkedAt).toLocaleString("en-AU")}
                  </small>
                </div>
                <span
                  className={
                    getStyles(selectedCard.status).color === "warning"
                      ? "badge rounded-pill bg-warning-subtle text-warning-soft"
                      : `badge rounded-pill bg-${getStyles(selectedCard.status).color}`
                  }
                  style={{ fontFamily: "Roboto, sans-serif", fontSize: 12, padding: "6px 12px", alignSelf: "center", whiteSpace: "nowrap" }}
                >
                  {formatStatusLabel(selectedCard.status)}
                </span>
              </div>

              {/*Body*/}
              <div className="modal-body d-flex flex-column gap-2">
                <div className="border rounded p-3">
                  <div className="fw-bold mb-1">Issuer</div>
                  <div className="text-muted small">{selectedCard.issuer ?? "Unknown"}</div>
                </div>

                <div className="border rounded p-3">
                  <div className="fw-bold mb-1">TLS Version</div>
                  <div className="text-muted small">{selectedCard.tlsVersion ?? "Unknown"}</div>
                </div>

                <div className="border rounded p-3">
                  <div className="fw-bold mb-1">Valid Until</div>
                  <div className="text-muted small">
                    {selectedCard.daysUntilExpiry <= 0 ? (
                      <>
                        {new Date(selectedCard.expiresAt).toLocaleDateString()} (Expired)
                      </>
                    ) : (
                      <>
                        {new Date(selectedCard.expiresAt).toLocaleDateString()} (
                        {selectedCard.daysUntilExpiry} days till expiry)
                      </>
                    )}
                  </div>
                </div>

                {selectedCard.issues?.length > 0 && (
                  <div className="mt-3">
                    <div className="fw-bold mb-1">Issues</div>
                    <IssueRecommend issues={selectedCard.issues} />
                  </div>
                )}
              </div>

              {/*Footer*/}
              <div className="modal-footer border-0">
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSelectedCard(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const Pagination = ({ certificatesPerPage, totalCertificates, setCurrentPage, currentPage }) => {
  const totalPages = Math.ceil(totalCertificates / certificatesPerPage);

  if (totalPages <= 1) return null;

  const pageSet = new Set([1, totalPages, currentPage]);
  if (currentPage > 1) pageSet.add(currentPage - 1);
  if (currentPage < totalPages) pageSet.add(currentPage + 1);
  const sorted = [...pageSet].sort((a, b) => a - b);

  const items = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) items.push("ellipsis-" + i);
    items.push(sorted[i]);
  }

  return (
    <nav>
      <ul className="pagination justify-content-center">
        <li className={`page-item ${currentPage === 1 ? "disabled" : ""}`}>
          <button className="page-link" onClick={() => setCurrentPage(p => p - 1)} disabled={currentPage === 1}>
            <ChevronLeft size={15} />
          </button>
        </li>
        {items.map((item) =>
          typeof item === "string" ? (
            <li key={item} className="page-item disabled">
              <span className="page-link">…</span>
            </li>
          ) : (
            <li key={item} className={`page-item ${currentPage === item ? "active" : ""}`}>
              <button className="page-link" onClick={() => setCurrentPage(item)}>
                {item}
              </button>
            </li>
          )
        )}
        <li className={`page-item ${currentPage === totalPages ? "disabled" : ""}`}>
          <button className="page-link" onClick={() => setCurrentPage(p => p + 1)} disabled={currentPage === totalPages}>
            <ChevronRight size={15} />
          </button>
        </li>
      </ul>
    </nav>
  );
};

export default Dashboard;