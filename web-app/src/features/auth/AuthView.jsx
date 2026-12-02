/**
 * @file AuthView.jsx
 * @description Minimalist authentication portal for WiseAccess Administrators.
 * Features:
 * - Controlled form inputs for credentials.
 * - Error handling for failed authentication.
 * - Automatic redirection upon successful JWT acquisition.
 * - Toggle between Login and Sign Up modes.
 */
import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import './AuthView.css';
import { useNavigate } from 'react-router-dom';

const AuthView = () => {
  const [mode, setMode] = useState('login'); // 'login' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const isLogin = mode === 'login';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!isLogin && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);

    try {
      const endpoint = isLogin ? '/api/auth/login' : '/api/auth/signup';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (response.ok) {
        if (isLogin) {
          login(data.token, data.user);
          navigate('/');
        } else {
          const loginResponse = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password }),
          });
          const loginData = await loginResponse.json();
          if (loginResponse.ok) {
            login(loginData.token, loginData.user);
            navigate('/');
          } else {
            setError('Account created but login failed. Please sign in manually.');
            setMode('login');
          }
        }
      } else {
        setError(
          data.error ||
            (isLogin
              ? 'Login failed. Please check your credentials.'
              : 'Sign up failed. Please try again.')
        );
      }
    } catch {
      setError('Could not connect to the server. Please try again later.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleModeSwitch = () => {
    setMode(isLogin ? 'signup' : 'login');
    setError('');
    setEmail('');
    setPassword('');
    setConfirmPassword('');
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-header">
          <h1>WiseAccess</h1>
          <p>Enterprise Compliance Portal</p>
        </div>

        <div className="auth-mode-label">
          <span>{isLogin ? 'Administrator Sign In' : 'Create Admin Account'}</span>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          {error && <div className="error-message">{error}</div>}

          <div className="form-group">
            <label htmlFor="email">Admin Email</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@wiseaccess.com"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
            />
          </div>

          {!isLogin && (
            <div className="form-group">
              <label htmlFor="confirmPassword">Confirm Password</label>
              <input
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                required
              />
            </div>
          )}

          <button type="submit" className="auth-button" disabled={isSubmitting}>
            {isSubmitting
              ? isLogin
                ? 'Authenticating...'
                : 'Creating Account...'
              : isLogin
              ? 'Sign In'
              : 'Create Account'}
          </button>

          <button
            type="button"
            className="auth-switch-button"
            onClick={handleModeSwitch}
          >
            {isLogin
              ? "Don't have an account? Sign up"
              : 'Already have an account? Sign in'}
          </button>
        </form>

        <div className="auth-footer">
          <p>Secured by Azure PostgreSQL & JWT</p>
        </div>
      </div>
    </div>
  );
};

export default AuthView;