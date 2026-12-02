import pkg from 'pg';
const { Pool } = pkg;
import dotenv from 'dotenv';

// Load environment variables from .env file
dotenv.config();

/**
 * Database connection pool using the 'pg' library.
 * Configuration is loaded from environment variables (.env) to ensure
 * Zero-Hardcoding compliance and security.
 * 
 * NOTE: SSL is required for connecting to Azure Database for PostgreSQL 
 * Flexible Server. rejectUnauthorized is set to false to allow the self-signed
 * Azure root cert without manual CA installation in this dev environment.
 */
const pool = new Pool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT || 5432,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

/**
 * Execute a SQL query.
 * @param {string} text - The SQL query text.
 * @param {Array} params - Optional parameters for the query.
 */
export const query = (text, params) => pool.query(text, params);

export default pool;
