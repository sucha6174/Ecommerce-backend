const { resetEnvCache } = require('../../src/config/env');
const { getPool, closePool } = require('../../src/config/database');
const { closeRedis } = require('../../src/config/redis');
const { runMigrations } = require('../../src/db/migrate');

const DEFAULT_TEST_DB = 'postgres://ecommerce:ecommerce_dev_pass@localhost:5432/ecommerce';

async function setupTestDatabase() {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || DEFAULT_TEST_DB;
  process.env.REDIS_URL = process.env.TEST_REDIS_URL || process.env.REDIS_URL || 'redis://localhost:6379';
  process.env.RUN_MIGRATIONS_ON_START = 'false';
  process.env.RUN_SEED_ON_START = 'false';
  resetEnvCache();
  await runMigrations();
}

async function resetTables() {
  const pool = getPool();
  await pool.query(`
    TRUNCATE TABLE
      order_items,
      orders,
      cart_items,
      carts,
      pricing_rules,
      inventory,
      variants,
      products,
      categories
    RESTART IDENTITY CASCADE;
  `);
}

async function teardownTestDatabase() {
  await Promise.allSettled([closePool(), closeRedis()]);
}

module.exports = {
  setupTestDatabase,
  resetTables,
  teardownTestDatabase,
};
