const Redis = require('ioredis');
const { loadEnv } = require('./env');
const logger = require('./logger');

let sharedClient = null;

function createRedisConnection(options = {}) {
  const env = loadEnv();
  const client = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    retryStrategy(times) {
      return Math.min(times * 200, 5000);
    },
    ...options,
  });

  client.on('error', (err) => {
    logger.warn('Redis connection error', { error: err.message });
  });

  return client;
}

function getRedisClient() {
  if (!sharedClient) {
    sharedClient = createRedisConnection({ maxRetriesPerRequest: 2 });
  }
  return sharedClient;
}

async function checkRedisHealth() {
  try {
    const client = getRedisClient();
    const res = await client.ping();
    return res === 'PONG';
  } catch {
    return false;
  }
}

async function closeRedis() {
  if (sharedClient) {
    await sharedClient.quit();
    sharedClient = null;
  }
}

module.exports = {
  createRedisConnection,
  getRedisClient,
  checkRedisHealth,
  closeRedis,
};
