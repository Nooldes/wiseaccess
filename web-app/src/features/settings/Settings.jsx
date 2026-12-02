/**
 * @file Settings.jsx
 * @description Settings page for configuring TLS certificate compliance policies.
 *
 * Purpose:
 * - Present policy rule controls (validity period, key size, algorithms, etc.).
 */
import { useState, useEffect } from "react";
import { useAuth } from "../../context/AuthContext";
 
function Settings() {
  const [maxValidity, setMaxValidity] = useState(90);
  const [minKeySize, setMinKeySize] = useState("2048");
  const [sigAlgorithm, setSigAlgorithm] = useState("sha256+");
  const [expiryThreshold, setExpiryThreshold] = useState(14);
  const [selfSigned, setSelfSigned] = useState("flag");
  const [wildcard, setWildcard] = useState("allow");
  const [reportPeriod, setReportPeriod] = useState("30");
  const [message, setMessage] = useState(null);
  const { token } = useAuth();

  useEffect(() => {
    /**
     * Fetches organization-wide policy settings from the secure backend.
     * Requires a valid JWT token in the Authorization header.
     */
    async function fetchSettings() {
      try {
        const response = await fetch('/api/settings', {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (response.ok) {
          const data = await response.json();
          const s = data.settings;
          setMaxValidity(s.maxValidity);
          setMinKeySize(s.minKeySize);
          setSigAlgorithm(s.sigAlgorithm);
          setExpiryThreshold(s.expiryThreshold);
          setSelfSigned(s.selfSigned);
          setWildcard(s.wildcard);
          setReportPeriod(s.reportPeriod);
        }
      } catch {
        console.error("Failed to fetch settings");
      }
    }
    fetchSettings();
  }, [token]);
 
  /**
   * Persists updated policy settings to the centralized backend.
   * Injects the current JWT token to pass the API security gate.
   */
  async function handleSave() {
    setMessage(null);
    const settings = {
      maxValidity,
      minKeySize,
      sigAlgorithm,
      expiryThreshold,
      selfSigned,
      wildcard,
      reportPeriod,
    };
    
    try {
      const response = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}` 
        },
        body: JSON.stringify(settings)
      });

      if (response.ok) {
        setMessage({ type: 'success', text: 'Settings saved successfully!' });
      } else {
        setMessage({ type: 'danger', text: 'Failed to save settings.' });
      }
    } catch {
      setMessage({ type: 'danger', text: 'Error connecting to server.' });
    }
  }
 
  return (
    <div className="container py-4" style={{ maxWidth: 600 }}>
      <h5 className="fw-bold border-bottom pb-2 mb-3">Settings</h5>
 
      {message && (
        <div className={`alert alert-${message.type} py-2 small`} role="alert">
          {message.text}
        </div>
      )}

      <div className="mb-3">
        <label className="form-label fw-semibold small">
          Maximum Validity Period (days)
        </label>
        <input
          type="number"
          className="form-control form-control-sm"
          value={maxValidity}
          min={1}
          max={825}
          onChange={(e) => setMaxValidity(Number(e.target.value))}
        />
      </div>
 
      <div className="mb-3">
        <label className="form-label fw-semibold small">
          Minimum RSA Key Size
        </label>
        <select
          className="form-select form-select-sm"
          value={minKeySize}
          onChange={(e) => setMinKeySize(e.target.value)}
        >
          <option value="2048">2048 bits</option>
          <option value="3072">3072 bits</option>
          <option value="4096">4096 bits</option>
        </select>
      </div>
 
      <div className="mb-3">
        <label className="form-label fw-semibold small">
          Signature Algorithm
        </label>
        <select
          className="form-select form-select-sm"
          value={sigAlgorithm}
          onChange={(e) => setSigAlgorithm(e.target.value)}
        >
          <option value="sha256+">SHA-256 or higher</option>
          <option value="sha384+">SHA-384 or higher</option>
        </select>
      </div>
 
      <div className="mb-3">
        <label className="form-label fw-semibold small">
          Expiry Warning Threshold (days)
        </label>
        <input
          type="number"
          className="form-control form-control-sm"
          value={expiryThreshold}
          min={1}
          max={365}
          onChange={(e) => setExpiryThreshold(Number(e.target.value))}
        />
      </div>
 
      <div className="mb-3">
        <label className="form-label fw-semibold small">
          Self-Signed Certificates
        </label>
        <select
          className="form-select form-select-sm"
          value={selfSigned}
          onChange={(e) => setSelfSigned(e.target.value)}
        >
          <option value="flag">Flag</option>
          <option value="allow">Allow</option>
          <option value="block">Block</option>
        </select>
      </div>
 
      <div className="mb-3">
        <label className="form-label fw-semibold small">
          Wildcard Certificates
        </label>
        <select
          className="form-select form-select-sm"
          value={wildcard}
          onChange={(e) => setWildcard(e.target.value)}
        >
          <option value="allow">Allow</option>
          <option value="flag">Flag</option>
          <option value="block">Block</option>
        </select>
      </div>
 
      <div className="mb-3">
        <label className="form-label fw-semibold small">Report Period</label>
        <select
          className="form-select form-select-sm"
          value={reportPeriod}
          onChange={(e) => setReportPeriod(e.target.value)}
        >
          <option value="7">Last 7 days</option>
          <option value="14">Last 14 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
        </select>
      </div>
 
      <div className="d-flex gap-2 border-top pt-3 mt-4">
        <button className="btn btn-primary btn-sm d-flex align-items-center gap-1" onClick={handleSave}>
          Save
        </button>
      </div>
    </div>
  );
}
 
export default Settings;