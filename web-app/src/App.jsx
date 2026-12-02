/**
 * @file App.jsxass
 * @description Top-level shell for the dashboard frontend.
 *
 * Responsibilities:
 * - Define the route map for the dashboard pages.
 * - Provide a shared layout wrapper (navbar + routed content).
 * - Keep navigation metadata in one place so links and routes stay aligned.
 *
 * Architectural note:
 * This component deliberately stays thin. Feature logic belongs in the
 * page components under src/features.
 */

import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Dashboard from './features/dashboard/Dashboard';
import Settings from './features/settings/Settings';
import Navbar from './components/layout/Navbar';
import { AuthProvider, useAuth } from './context/AuthContext';
import Devices from './features/devices/Devices';
import AuthView from './features/auth/AuthView';
import Support from './features/support/Support';
import Report from './features/report/Report';

const ProtectedRoute = ({ children }) => {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" replace />;
};

const CatchAll = () => {
  const { user } = useAuth();
  return <Navigate to={user ? '/' : '/login'} replace />;
};

const AppContent = () => {
  const { loading } = useAuth();

  if (loading) {
    return <div className="loading-screen">Loading WiseAccess...</div>;
  }

  const navLinks = [
    { path: '/', text: 'Home' },
    { path: '/devices', text: 'Devices' },
    { path: '/report', text: 'Report' },
    { path: '/settings', text: 'Settings' },

  ];

  return (
    <Routes>
      <Route path="/login" element={<AuthView />} />

      <Route
        path="/support"
        element={
          <ProtectedRoute>
            <Navbar brandText="WiseAccess" navLinks={navLinks} />
            <div className="main-content">
              <Support />
            </div>
          </ProtectedRoute>
        }
      />

      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Navbar brandText="WiseAccess" navLinks={navLinks} />
            <div className="main-content">
              <Dashboard />
            </div>
          </ProtectedRoute>
        }
      />
      <Route
        path="/devices"
        element={
          <ProtectedRoute>
            <Navbar brandText="WiseAccess" navLinks={navLinks} />
            <div className="main-content">
              <Devices />
            </div>
          </ProtectedRoute>
        }
      />
      <Route
        path="/report"
        element={
          <ProtectedRoute>
            <Navbar brandText="WiseAccess" navLinks={navLinks} />
            <div className="main-content">
              <Report />
            </div>
          </ProtectedRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedRoute>
            <Navbar brandText="WiseAccess" navLinks={navLinks} />
            <div className="main-content">
              <Settings />
            </div>
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<CatchAll />} />
    </Routes>
  );
};

function App() {
  return (
    <AuthProvider>
      <Router>
        <AppContent />
      </Router>
    </AuthProvider>
  );
}

export default App;