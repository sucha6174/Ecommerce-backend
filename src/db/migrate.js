const fs = require('fs');
const path = require('path');
const { getPool, closePool } = require('../config/database');
const logger = require('../config/logger');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

async function runMigrations() {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id SERIAL PRIMARY KEY,
        filename VARCHAR(255) UNIQUE NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((file) => file.endsWith('.sql'))
      .sort();

    const appliedRes = await client.query('SELECT filename FROM schema_migrations');
    const appliedSet = new Set(appliedRes.rows.map((row) => row.filename));

    const appliedNow = [];
    for (const filename of files) {
      if (appliedSet.has(filename)) continue;

      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
        await client.query('COMMIT');
        appliedNow.push(filename);
        logger.info('Applied database migration', { filename });
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration failed (${filename}): ${err.message}`);
      }
    }

    if (appliedNow.length === 0) {
      logger.info('Database schema is already up to date');
    }

    return appliedNow;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  runMigrations()
    .then(() => closePool())
    .then(() => process.exit(0))
    .catch((err) => {
      logger.error('Migration execution failed', { error: err.message });
      closePool().finally(() => process.exit(1));
    });
}

module.exports = { runMigrations };
