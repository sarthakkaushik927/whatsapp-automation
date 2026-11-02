const { Pool } = require('pg');

function createPool(connectionString) {
  const pool = new Pool({ connectionString, max: 3 });
  pool.on('error', (err) => console.error('Postgres pool error:', err.message));
  return pool;
}

module.exports = { createPool };
