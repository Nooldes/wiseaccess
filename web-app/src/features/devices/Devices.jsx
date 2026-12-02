
import { useState, useEffect, useCallback } from "react";
import { Server, Plus, Copy, Check } from "lucide-react";
import { useAuth } from "../../context/AuthContext";


function Devices() {

  const [error, setError] = useState(null);
  const { token, logout } = useAuth();
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [enrolment, setEnrolment] = useState(null);
  const [copied, setCopied] = useState(false);
  const [tokenStatus, setTokenStatus] = useState(null);  // ← new


  const fetchDevices = useCallback(async () => {
    try {
      setLoading(true);
      const [rDevices, rTokenStatus] = await Promise.all([
        fetch("/api/devices", {
          method: "GET",
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch("/api/auth/enroltoken/status", {
          method: "GET",
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (rDevices.status === 401 || rTokenStatus.status === 401) {
          logout();
          return;
      }

      if (!rDevices.ok) {
        throw new Error(`Device Status ${rDevices.status}`);
      }

      if (!rTokenStatus.ok) {
        throw new Error(`Token Status ${rTokenStatus.status}`);
      }

      const devicesData = await rDevices.json();
      const tokenData = await rTokenStatus.json();
      setDevices(devicesData.allDevices ?? []);
      setTokenStatus(tokenData ?? {});
      setError(null);

    } catch (e) {

      console.error(e);
      setError("Failed to load devices.");

    } finally {
      setLoading(false);
    }
  }, [token, logout]);



  useEffect(() => {
    if (token) {
      fetchDevices().then(() => {});
    }
  }, [token, fetchDevices]);

  async function generateEnrolmentToken() {
    if (tokenStatus?.active && !window.confirm(
      "An active enrolment token already exists. Generating a new one will invalidate the previous token. Do you wish to continue?"
    )) return;
    try {
      const response = await fetch("/api/auth/enroltoken/add", {
        method: "GET",
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!response.ok) {

        throw new Error(`Status ${response.status}`);
      }
      const enrolmentData = await response.json();
      setEnrolment({
        enrolmentToken: enrolmentData.enrolmentToken,
        enrolmentTokenExpiry: enrolmentData.enrolmentTokenExpiry,
        organisationId: enrolmentData.organisationId,
      });

      setTokenStatus({
        active: true,
        expiresAt: enrolmentData.enrolmentTokenExpiry,
      });

    } catch (e) {

      console.error(e);

      setError("Failed to fetch enrolment token");
    }
  }

  async function revokeDevice(deviceId) {
    if (!window.confirm("Revoke this device? Its sensor will lose access immediately.")) return;
    try {
      const response = await fetch("/api/auth/enrolremove", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ deviceId })
      });


      if (!response.ok) {
        throw new Error(`Status ${response.status}`);
      }
      await fetchDevices();
    } catch {

      setError("Failed to remove device");
    }
  }

  async function revokeToken() {
    if (!window.confirm(
      "Revoke the enrolment token? Currently enrolled devices stay connected, " +
      "but no new devices will be able to enrol until you generate a new token."
    )) return;
    try {
      const response = await fetch("/api/auth/enroltoken/revoke", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`Status ${response.status}`);
      setTokenStatus({ active: false });
      setEnrolment(null);
    } catch (e) {
      console.error(e);
      setError("Failed to revoke enrolment token.");
    }
  }

  function copyConfig() {
    if (!enrolment) return;
    const config = JSON.stringify(
      {
        organisationId: enrolment.organisationId,
        enrolmentToken: enrolment.enrolmentToken,
        backendBaseUrl: `${window.location.origin}/api`,
        displayName: null
      },
      null,
      2
    );
    navigator.clipboard.writeText(config).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });

  }

  function formatTimeDistance(date) {
    const ms = date- Date.now();
    if (ms <= 0) return "expired";
    const hours = ms / 3600000;
    if (hours < 24) return `${Math.round(hours)} hour${Math.round(hours) === 1 ? "" : "s"}`;
    const days = Math.round(hours / 24);
    return `${days} day${days === 1 ? "" : "s"}`;
  }



  return (
    <div className="container py-4" style={{ maxWidth: 720 }}>
      <div className="d-flex align-items-center justify-content-between border-bottom pb-2 mb-3">
        <h5 className="fw-bold d-flex align-items-center gap-2" style={{
          fontFamily: "'Space Grotesk', sans-serif",
          fontWeight: 100,
          fontSize: "1.6rem" }}>
          Connected Devices
        </h5>
        <button
          className="btn btn-primary btn-sm d-flex align-items-center gap-1"
          onClick={generateEnrolmentToken}
        >
          <Plus size={14} /> Enrol new device
        </button>
      </div>

      {error && <div className="alert alert-danger py-2 small">{error}</div>}

      {enrolment && (
        <div className="card mb-3">
          <div className="card-body">
            <h6 className="card-title mb-3">Save this enrolment configuration</h6>
            <div className="alert alert-warning py-2 px-3 small mb-3">
              <strong>Shown only once.</strong> Copy this into{" "}
              <code>user_config.json</code> before refreshing the page.
            </div>


            <pre
              className="bg-light p-2 small mb-2"
              style={{ whiteSpace: "pre-wrap", wordBreak: "break-all" }}
            >

              {`{
  "organisationId": ${enrolment.organisationId},
  "enrolmentToken": "${enrolment.enrolmentToken}",
  "backendBaseUrl": "${window.location.origin}/api",
  "displayName": null

}`}
            </pre>
            <p className="text-muted small mb-2">
              Optional: replace <code>null</code> in <code>displayName</code> with an identifier
              (e.g. <code>"Reception PC"</code>), leaves the device's hostname as the fallback.
            </p>
            <div className="d-flex gap-2">
              <button
                className="btn btn-outline-secondary btn-sm d-flex align-items-center gap-1"
                onClick={copyConfig}
              >
                {copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy config</>}
              </button>
              <button
                className="btn btn-outline-secondary btn-sm"
                onClick={() => setEnrolment(null)}
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
      {!loading && tokenStatus && (
        tokenStatus?.active ? (
          <div className="bg-danger bg-opacity-10 rounded px-3 py-2 mb-3 small d-flex justify-content-between align-items-center gap-3">
            <span className="flex-grow-1">
              Active enrolment token expires in{" "}
              <strong>{formatTimeDistance(new Date(tokenStatus.expiresAt))}</strong>.
            </span>
            <button className="btn btn-sm btn-outline-danger flex-shrink-0" onClick={revokeToken}>
              Revoke
            </button>
          </div>
        ) : (
          <div className="alert alert-secondary py-2 mb-3 small">
            No active enrolment token. Generate one to enrol new devices.
          </div>
        )
      )}



      {loading ? (
        <div className="text-muted small">Loading devices…</div>
      ) : devices.length === 0 ? (
        <div className="text-muted small">No devices enrolled yet.</div>
      ) : (
        <div className="card shadow-sm">
          <div className="table-responsive">
            <table className="table table-sm mb-0 small">
              <thead className="table-light">
                <tr>
                  <th>Hostname</th>
                  <th>Enrolled</th>
                  <th style={{ width: 1 }}></th>
                </tr>
              </thead>
              <tbody>
                {devices.map((d) => (
                  <tr key={d.id}>
                    <td className="fw-semibold">{d.hostname}</td>
                    <td>{new Date(d.created_at).toLocaleString()}</td>
                    <td>
                      <button
                        className="btn btn-outline-danger btn-sm"
                        onClick={() => revokeDevice(d.id)}
                      >
                        Revoke
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default Devices;