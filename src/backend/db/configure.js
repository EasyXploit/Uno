// configure.js
// Configures and exports the PostgreSQL database connection using the 'pg' module.

// Imports the required modules
const { Pool } = require('pg');

// Loads the environment variables from the .env file
require('dotenv').config({ path: '../../.env', quiet: true});

// Creates a new PostgreSQL connection pool using the environment variables, or default values if not set
const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'uno',
  password: process.env.DB_PASSWORD || '',
  port: process.env.DB_PORT || 5432,
  max: 20,                   // maximum number of clients in the pool
  idleTimeoutMillis: 30000,  // close idle clients after 30s
  connectionTimeoutMillis: 15000 // wait up to 15s for a connection before timing out
});

// Exports the pool for use in other parts of the application
module.exports = pool;
