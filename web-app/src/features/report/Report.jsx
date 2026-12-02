/**
 * @file Report.jsx
 * @description Compliance report view (Requirement R4).
 *
 * Lets an administrator pick a date range and generate a report summarising
 * certificate compliance "over a period of browsing activity". Data is
 * aggregated server-side from the append-only scan_history table (no row cap),
 * and the report can be exported as a CSV artifact.
 */
import { useCallback, useEffect, useState } from "react";
import { CheckCircle, XCircle, AlertTriangle, Download } from "lucide-react";
import { useAuth } from "../../context/AuthContext";

// Friendly labels for the issue-type breakdown returned by the backend.
const ISSUE_TYPE_LABELS = {
  expiry: "Expiry",
  TLSVersion: "Outdated TLS version",
  RSAKeySize: "Weak RSA key",
  CipherSuite: "Deprecated cipher suite",
  deprecatedHashingAlgorithm: "Deprecated signature hash",
  SubjectSanIssue: "Subject / SAN issue",
  openSSLError: "Chain / trust error",
  unknown: "Other",
};

function statusStyle(type) {
  switch (type) {
    case "compliant":
      return { color: "success", icon: <CheckCircle size={28} /> };
    case "warning":
      return { color: "warning", icon: <AlertTriangle size={28} /> };
    case "non compliant":
      return { color: "danger", icon: <XCircle size={28} /> };
    default:
      return { color: "secondary", icon: null };
  }
}

function statusLabel(status) {
  if (status === "non compliant") return "Non Compliant";
  if (status === "warning") return "Warning";
  if (status === "compliant") return "Compliant";
  return status;
}

// Compact, human-readable rendering of a structured issue object.
function formatIssue(issue) {
  if (!issue) return null;
  if (typeof issue === "string") return issue;
  switch (issue.type) {
    case "expiry":
      if (issue.severity === "expired") {
        return `Expired ${Math.abs(issue.expiryDays)} day(s) ago`;
      }
      return `Expires in ${issue.expiryDays} day(s)`;
    case "TLSVersion":
      return `Outdated TLS version: ${issue.version || "unknown"}`;
    case "RSAKeySize":
      return `Weak RSA key: ${issue.bits}-bit (min ${issue.requiredBits})`;
    case "CipherSuite":
      return `Deprecated cipher suite: ${issue.cipher || issue.matched || "unknown"}`;
    case "deprecatedHashingAlgorithm":
      return `Deprecated signature hash: ${issue.deprecatedHash || "unknown"}`;
    case "SubjectSanIssue":
      return `Subject/SAN issue: ${issue.specific || "unknown"}`;
    case "openSSLError":
      return `Chain/trust error: ${issue.specific || "unknown"}`;
    default:
      return issue.type || null;
  }
}

// Default date range: the last 30 days, formatted as YYYY-MM-DD for <input type=date>.
function isoDay(date) {
  return date.toISOString().slice(0, 10);
}

function csvEscape(value) {
  const s = value == null ? "" : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildCsv(report) {
  const lines = [];
  lines.push("WiseAccess Compliance Report");
  lines.push(`Period,${csvEscape(report.period.from)},${csvEscape(report.period.to)}`);
  lines.push(`Generated At,${csvEscape(report.generatedAt)}`);
  lines.push(`Total Observations,${report.totals.observations}`);
  lines.push(`Distinct Domains,${report.totals.distinctDomains}`);
  lines.push("");
  lines.push("Status,Count");
  for (const s of report.summary) lines.push(`${csvEscape(statusLabel(s.type))},${s.number}`);
  lines.push("");
  lines.push(
    [
      "Domain",
      "Status",
      "Issuer",
      "TLS Version",
      "Cipher Suite",
      "Key Bits",
      "Expires At",
      "Days Until Expiry",
      "Last Checked",
      "Issues",
    ].join(",")
  );
  for (const d of report.domains) {
    const issues = (d.issues || []).map(formatIssue).filter(Boolean).join("; ");
    lines.push(
      [
        csvEscape(d.domain),
        csvEscape(statusLabel(d.status)),
        csvEscape(d.issuer),
        csvEscape(d.tlsVersion),
        csvEscape(d.cipherSuite),
        csvEscape(d.keyBits),
        csvEscape(d.expiresAt),
        csvEscape(d.daysUntilExpiry),
        csvEscape(d.checkedAt),
        csvEscape(issues),
      ].join(",")
    );
  }
  return lines.join("\n");
}

function Report() {
  const { token, logout } = useAuth();
  const [from, setFrom] = useState(() => isoDay(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)));
  const [to, setTo] = useState(() => isoDay(new Date()));
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ from, to });
      const response = await fetch(`/api/report?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        logout();
        return;
      }
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const data = await response.json();
      setReport(data);
    } catch (err) {
      console.error(err);
      setError("Failed to generate report.");
    } finally {
      setLoading(false);
    }
  }, [token, logout, from, to]);

  // Generate once on mount with the default range.
  useEffect(() => {
    fetchReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  function downloadCsv() {
    if (!report) return;
    const csv = buildCsv(report);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `wiseaccess-report_${from}_to_${to}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const maxDailyCount = report?.dailyObservations?.reduce((m, d) => Math.max(m, d.count), 0) || 0;

  return (
    <div className="container-fluid py-4">
      <div className="d-flex align-items-center justify-content-between mb-3 flex-wrap gap-2">
        <h5 className="fw-bold mb-0">Compliance Report</h5>
        <button
          className="btn btn-outline-secondary btn-sm d-flex align-items-center gap-1"
          onClick={downloadCsv}
          disabled={!report || report.domains.length === 0}
        >
          <Download size={16} /> Download CSV
        </button>
      </div>

      {/* Date range controls */}
      <div className="card border p-3 mb-4" style={{ borderRadius: 8 }}>
        <div className="row g-2 align-items-end">
          <div className="col-12 col-md-4">
            <label className="form-label fw-semibold small mb-1">From</label>
            <input
              type="date"
              className="form-control form-control-sm"
              value={from}
              max={to}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div className="col-12 col-md-4">
            <label className="form-label fw-semibold small mb-1">To</label>
            <input
              type="date"
              className="form-control form-control-sm"
              value={to}
              min={from}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          <div className="col-12 col-md-4">
            <button className="btn btn-primary btn-sm w-100" onClick={fetchReport} disabled={loading}>
              {loading ? "Generating..." : "Generate Report"}
            </button>
          </div>
        </div>
      </div>

      {error && <div className="alert alert-danger py-2 small">{error}</div>}

      {loading ? (
        <div className="text-center text-muted mt-4">Generating report...</div>
      ) : report ? (
        <>
          {/* Period / meta header */}
          <p className="text-muted small mb-3">
            Covering{" "}
            <strong>{new Date(report.period.from).toLocaleDateString("en-AU")}</strong> –{" "}
            <strong>{new Date(report.period.to).toLocaleDateString("en-AU")}</strong>
            {" · "}generated {new Date(report.generatedAt).toLocaleString("en-AU")}
            {" · "}
            {report.totals.observations} observation
            {report.totals.observations === 1 ? "" : "s"} across {report.totals.distinctDomains}{" "}
            domain{report.totals.distinctDomains === 1 ? "" : "s"}
          </p>

          {/* Summary cards */}
          <div className="row g-3 mb-4">
            {report.summary.map((item) => {
              const { color, icon } = statusStyle(item.type);
              return (
                <div className="col-12 col-md-4" key={item.type}>
                  <div className={`card border-${color} bg-${color} bg-opacity-10 shadow-sm h-100`}>
                    <div className="card-body d-flex align-items-center justify-content-between py-3">
                      <div>
                        <h6 className="text-uppercase small mb-1">{statusLabel(item.type)}</h6>
                        <h2 className={`text-${color} mb-0`}>{item.number}</h2>
                      </div>
                      <div className={`text-${color}`}>{icon}</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="row g-4">
            {/* Issue breakdown */}
            <div className="col-12 col-lg-5">
              <div className="card border p-3 h-100" style={{ borderRadius: 8 }}>
                <h6 className="fw-bold mb-3">Issues by Type</h6>
                {Object.keys(report.issueBreakdown).length === 0 ? (
                  <p className="text-muted small mb-0">No issues detected in this period.</p>
                ) : (
                  <ul className="list-unstyled mb-0">
                    {Object.entries(report.issueBreakdown)
                      .sort((a, b) => b[1] - a[1])
                      .map(([type, count]) => (
                        <li
                          key={type}
                          className="d-flex justify-content-between border-bottom py-2 small"
                        >
                          <span>{ISSUE_TYPE_LABELS[type] || type}</span>
                          <span className="fw-semibold">{count}</span>
                        </li>
                      ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Daily activity */}
            <div className="col-12 col-lg-7">
              <div className="card border p-3 h-100" style={{ borderRadius: 8 }}>
                <h6 className="fw-bold mb-3">Browsing Activity (observations per day)</h6>
                {report.dailyObservations.length === 0 ? (
                  <p className="text-muted small mb-0">No activity recorded in this period.</p>
                ) : (
                  <div className="d-flex flex-column gap-1">
                    {report.dailyObservations.map((d) => (
                      <div key={d.date} className="d-flex align-items-center gap-2 small">
                        <span style={{ width: 90 }} className="text-muted">
                          {d.date}
                        </span>
                        <div className="flex-grow-1 bg-light rounded" style={{ height: 14 }}>
                          <div
                            className="bg-primary rounded"
                            style={{
                              height: 14,
                              width: maxDailyCount ? `${(d.count / maxDailyCount) * 100}%` : "0%",
                            }}
                          />
                        </div>
                        <span style={{ width: 32 }} className="text-end fw-semibold">
                          {d.count}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Per-domain detail */}
          <div className="card border mt-4" style={{ borderRadius: 8 }}>
            <div className="card-body">
              <h6 className="fw-bold mb-3">Domains ({report.domains.length})</h6>
              <div className="table-responsive">
                <table className="table table-sm table-hover mb-0 small align-middle">
                  <thead className="table-light">
                    <tr>
                      <th>Domain</th>
                      <th>Status</th>
                      <th>Issuer</th>
                      <th>TLS</th>
                      <th>Expires</th>
                      <th>Issues</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.domains.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="text-center text-muted py-3">
                          No certificates observed in this period.
                        </td>
                      </tr>
                    ) : (
                      report.domains.map((d) => {
                        const { color } = statusStyle(d.status);
                        const issues = (d.issues || []).map(formatIssue).filter(Boolean);
                        return (
                          <tr key={`${d.domain}-${d.id}`}>
                            <td className="fw-semibold">{d.domain}</td>
                            <td>
                              <span className={`badge rounded-pill bg-${color} bg-opacity-10 border border-${color} text-${color}`}>
                                {statusLabel(d.status)}
                              </span>
                            </td>
                            <td>{d.issuer || "—"}</td>
                            <td>{d.tlsVersion || "—"}</td>
                            <td>
                              {d.expiresAt ? new Date(d.expiresAt).toLocaleDateString("en-AU") : "—"}
                            </td>
                            <td>
                              {issues.length === 0 ? (
                                <span className="text-muted">—</span>
                              ) : (
                                <ul className="mb-0 ps-3">
                                  {issues.map((text, i) => (
                                    <li key={i}>{text}</li>
                                  ))}
                                </ul>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default Report;
