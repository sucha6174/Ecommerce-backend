const { loadEnv } = require('./config/env');
const { closePool } = require('./config/database');
const { closeRedis } = require('./config/redis');
const logger = require('./config/logger');
const { runMigrations } = require('./db/migrate');
const { seedDatabase } = require('./db/seed');
const { createApp } = require('./app');

async function startServer() {
  const env = loadEnv();

  if (env.RUN_MIGRATIONS_ON_START) {
    await runMigrations();
  }

  if (env.RUN_SEED_ON_START) {
    await seedDatabase();
  }

  const app = createApp();
  const server = app.listen(env.PORT, '0.0.0.0', () => {
    logger.info('API server listening', {
      port: env.PORT,
      environment: env.NODE_ENV,
      docs: `http://localhost:${env.PORT}/api-docs`,
    });
  });

  const shutdown = async (signal) => {
    logger.info('Graceful shutdown initiated', { signal });
    server.close(async () => {
      await Promise.allSettled([closePool(), closeRedis()]);
      logger.info('Shutdown complete');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    logger.error('Failed to start server', { error: err.message });
    process.exit(1);
  });
}

module.exports = { startServer };
