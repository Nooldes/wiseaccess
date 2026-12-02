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
import { CheckCircle, AlertTriangle, XCircle } from "lucide-react";
import { useAuth } from "../../context/AuthContext";

function Dashboard() {
  const [report, setReport] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { token } = useAuth();

  useEffect(() => {    
    async function fetchData() {
      try {
		const response = await fetch("/api/dashboard", {
          headers: { 'Authorization': `Bearer ${token}` }
        });
		const reportData = await response.json();
		setReport(reportData.summary);
      } catch {
        setError("Failed to load dashboard data");
      } finally {
		setLoading(false);
      }
    }

    async function fetchAlerts() {
      try {
	  const response = await fetch("/api/dashboard", {
        headers: { 'Authorization': `Bearer ${token}` }
      });
	  const reportData = await response.json();
	  setAlerts(reportData.recentScans.map((scan) => ({
		  domain: scan.domain,
          type: scan.status,
          description: scan.issues?.[0] ?? `Expires in ${scan.daysUntilExpiry} days`
		  })));
      } catch {
        setError("Failed to load dashboard data");
      } finally {
        setLoading(false);
      }
    }

    fetchData();
    fetchAlerts();
  }, [token]);

  // Map report category to a visual system token.
  // Keeping this mapping centralized avoids scattered colour/icon logic in JSX.
  const getStyles = (type) => {
    switch (type) {
      case "compliant":
        return {
          color: "success",
          icon: <CheckCircle size={40} />
        };
      case "expiring":
        return {
          color: "warning",
          icon: <AlertTriangle size={40} />
        };
      case "non compliant":
        return {
          color: "danger",
          icon: <XCircle size={40} />
        };
      default:
        return {
          color: "secondary",
          icon: null
        };
    }
  };

  if (loading) {
    // Keep initial state explicit while report payload is fetched.
    return <div className="text-center mt-5">Loading dashboard...</div>;
  }

  if (error) {
    // Surface fetch failures in place instead of rendering empty cards.
    return <div className="text-center text-danger mt-5">{error}</div>;
  }

  return (
    <div className="container py-5">
      <div className="row">
        <div className="col-md-8">
          <div className="w-100">

            {/* Search Row */}
            <div className="row mb-4">
              <div className="col-12">
                <input
                  type="text"
                  className="form-control"
                  placeholder="Search certificate..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
          </div>
          { /* Report Data */ }
          <div className="row g-3 w-100">
            {report.map((item, index) => {
              const { color, icon } = getStyles(item.type);
              return (
                <div className="col-12 col-md-4" key={index}>
                  <div className={`card border-${color} bg-${color} bg-opacity-10 shadow-sm h-100`}>
                    <div className="card-body text-center">
                      
                      <div className={`text-${color} mb-2`}>
                        {icon}
                      </div>

                      <h6 className="text-muted text-uppercase">
                        {item.type}
                      </h6>

                      <h1 className={`display-5 text-${color}`}>
                        {item.number}
                      </h1>

                    </div>
                  </div>
                </div>
              )
            })}
            
          </div>
        </div>
        
        { /* Alerts Column */ }
        <div className="col-md-4">
          <div className="card shadow-sm">
            <div className="card-body">
              <h5 className="card-title mb-3">Recent Alerts</h5>

              <div className="d-flex flex-column gap-3">
                {alerts.map((alert, index) => {
                  const { color, icon } = getStyles(alert.type);

                  return (
                    <div
                      key={index}
                      className={`card bg-${color} bg-opacity-10 border-0`}
                    >
                      <div className="card-body d-flex align-items-center">

                        {/* Icon */}
                        <div className={`text-${color} me-3`}>
                          {icon}
                        </div>

                        {/* Content */}
                        <div>
                          <div className="fw-bold">
                            {alert.domain}
                          </div>

                          <div className="text-muted small">
                            {alert.description}
                          </div>
                        </div>

                      </div>
                    </div>
                  );
                })}
              </div>

            </div>
          </div>
        </div>
      </div>       
    </div>    
  )
}

export default Dashboard;