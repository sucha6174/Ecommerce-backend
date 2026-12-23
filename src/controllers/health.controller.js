const { checkDatabaseHealth } = require('../config/database');
const { checkRedisHealth } = require('../config/redis');
const asyncHandler = require('../utils/asyncHandler');

const getHealth = asyncHandler(async (_req, res) => {
  const [dbHealthy, redisHealthy] = await Promise.all([
    checkDatabaseHealth().catch(() => false),
    checkRedisHealth().catch(() => false),
  ]);

  const status = dbHealthy ? 'ok' : 'degraded';
  const httpStatus = dbHealthy ? 200 : 503;

  res.status(httpStatus).json({
    status,
    timestamp: new Date().toISOString(),
    uptime_seconds: Math.floor(process.uptime()),
    services: {
      database: dbHealthy ? 'up' : 'down',
      redis: redisHealthy ? 'up' : 'down',
    },
  });
});

module.exports = { getHealth };
