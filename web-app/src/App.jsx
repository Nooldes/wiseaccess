/**
 * @file App.jsx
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
import LoginView from './features/auth/LoginView';
import { AuthProvider, useAuth } from './context/AuthContext';

const AppContent = () => {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="loading-screen">Loading WiseAccess...</div>;
  }

  if (!user) {
    return <LoginView />;
  }

  const navLinks = [
    { path: '/', text: 'Home' },
    { path: '/settings', text: 'Settings' }
  ];

  return (
    <div>
      <Navbar brandText="Dashboard" navLinks={navLinks} />
      <div className="main-content">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </div>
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
