/**
 * @file AuthContext.jsx
 * @description Global state provider for User Authentication.
 * Manages the JWT token, session persistence in localStorage, and
 * provides the 'user' object to the rest of the application.
 */
/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect } from 'react';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  // Initialize state from localStorage immediately to avoid a 'flicker' 
  // and to satisfy React linting rules regarding synchronous state updates in effects.
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [user, setUser] = useState(() => {
    const savedToken = localStorage.getItem('token');
    // NOTE: In a production environment, we would verify the token with the /api/auth/me 
    // endpoint here. For the prototype, existence of a token implies an admin session.
    return savedToken ? { email: 'admin@wiseaccess.com' } : null;
  });
  const [loading] = useState(false);

  // Sync token to localStorage whenever it changes. 
  // This is kept in an effect to ensure the browser's persistent storage stays 
  // in sync with the application's memory.
  useEffect(() => {
    if (token) {
      localStorage.setItem('token', token);
    } else {
      localStorage.removeItem('token');
    }
  }, [token]);

  /**
   * Updates the global authentication state upon successful login.
   * @param {string} newToken - The JWT issued by the backend.
   * @param {Object} userData - User profile details (email, role).
   */
  const login = (newToken, userData) => {
    setToken(newToken);
    setUser(userData);
  };

  /**
   * Clears the authentication session and redirects the user to the login portal.
   */
  const logout = () => {
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, login, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
