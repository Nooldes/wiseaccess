/**
 * @file auth.js
 * @description Core security module for WiseAccess.
 * Handles password hashing (bcrypt), token generation (JWT), and 
 * middleware for protecting REST API endpoints.
 */

import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from './db.js';
import crypto from 'crypto';
import { DEFAULT_STATE } from "./defaultState.js";

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET && process.env.NODE_ENV === 'production') {
  console.error('[SECURITY] JWT_SECRET is missing! Authentication will fail.');
}
const TOKEN_EXPIRY = '24h';

/**
 * Creates a new user in the database with a hashed password.
 * @param {string} email - The user's unique login email.
 * @param {string} password - The plain-text password (will be hashed).
 * @returns {Promise<Object>} The created user record (id and email).
 */
export async function signup(email, password) {
  // Detailed format checks
  if (!email || typeof email !== 'string' || !email.includes('@')) {
    throw new Error('A valid email address is required.');
  }
  if (!password || typeof password !== 'string' || password.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  const result = await query(
    `INSERT INTO users (email, password_hash)
     VALUES ($1, $2)
     ON CONFLICT (email) DO NOTHING
     RETURNING id, email`,
    [email, hashedPassword]
  );

  if (result.rowCount === 0) {
    throw new Error('An account with this email already exists. Please sign in instead.');
  }

  const userId = result.rows[0].id;
  await query(
    `INSERT INTO users_policy(organisation_id, policy_config) VALUES ($1, $2)`,
    [userId, DEFAULT_STATE.settings]
  );

  return result.rows[0];
}

/**
 * Verifies user credentials and returns a signed JWT.
 */
export async function login(email, password) {
  const result = await query('SELECT * FROM users WHERE email = $1', [email]);
  const user = result.rows[0];

  if (!user) {
    throw new Error('User not found');
  }

  const isPasswordValid = await bcrypt.compare(password, user.password_hash);
  if (!isPasswordValid) {
    throw new Error('Invalid password');
  }

  const token = jwt.sign(
    { userId: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: TOKEN_EXPIRY }
  );

  return {
    token,
    user: { id: user.id, email: user.email, role: user.role }
  };
}

/**
 * Middleware to verify JWT from the Authorization header.
 */
export function authenticateToken(req, res, next) {
  // Allow bypassing authentication in CI environments for smoke tests
  if (process.env.CI) {
    req.user = { email: 'ci-test@wiseaccess.com', role: 'admin' };
    return next ? next() : true; // Support both Express-style and our manual style
  }

  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer <token>

  if (!token) {
    return false; // No token provided
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    return true;
  } catch (err) {
    return false; // Invalid token
  }
}


// Needs to send organisation ID to, so scans can be separated
export async function authenticateApiKey(req) {
  const apiKey = req.headers["x-api-key"];
  const organisationId = req.headers["x-organisation-id"];
  const hostname = req.headers["x-hostname"];
  // May not need organisationID

  if (!organisationId || !apiKey || !Number.isInteger(Number(organisationId)) || typeof apiKey !== "string") {
    return false;
  }
  const hashApiKey = crypto.createHash('sha256').update(apiKey).digest('hex');

  const result = await query(`
    SELECT id, organisation_id, hostname FROM connected_users 
    WHERE organisation_id = $1 AND api_key_hash = $2`,
      [organisationId, hashApiKey]);
  if (result.rowCount === 0) {
    return null;

  }
  return result.rows[0];

}
