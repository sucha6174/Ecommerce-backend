const { Queue, Worker } = require('bullmq');
const { loadEnv } = require('../config/env');
const { closePool } = require('../config/database');
const { createRedisConnection } = require('../config/redis');
const logger = require('../config/logger');
const { releaseExpiredReservations } = require('../services/reservationExpiration.service');

const QUEUE_NAME = 'inventory-reservation-expiration';
const JOB_NAME = 'release-expired-reservations';

async function startWorker() {
  const env = loadEnv();
  const queueConnection = createRedisConnection();
  const workerConnection = createRedisConnection();

  const queue = new Queue(QUEUE_NAME, {
    connection: queueConnection,
    defaultJobOptions: {
      removeOnComplete: 50,
      removeOnFail: 100,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
    },
  });

  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      logger.debug('Processing reservation expiration job', { job_id: job.id });
      const summary = await releaseExpiredReservations({
        batchSize: env.EXPIRATION_BATCH_SIZE,
      });
      return summary;
    },
    {
      connection: workerConnection,
      concurrency: 1,
    }
  );

  worker.on('completed', (job, result) => {
    if (result && result.expired_items_processed > 0) {
      logger.info('Expiration job completed', { job_id: job.id, ...result });
    }
  });

  worker.on('failed', (job, err) => {
    logger.error('Expiration job failed', {
      job_id: job ? job.id : null,
      error: err.message,
    });
  });

  // Register repeatable schedule using BullMQ Job Scheduler (with idempotent scheduler ID)
  if (typeof queue.upsertJobScheduler === 'function') {
    await queue.upsertJobScheduler(
      'periodic-expiration-sweep',
      { every: env.EXPIRATION_INTERVAL_MS },
      { name: JOB_NAME, data: {} }
    );
  } else {
    await queue.add(
      JOB_NAME,
      {},
      {
        repeat: { every: env.EXPIRATION_INTERVAL_MS },
        jobId: 'periodic-expiration-sweep',
      }
    );
  }

  // Enqueue an immediate sweep on worker boot
  await queue.add(JOB_NAME, { reason: 'startup' });

  logger.info('Background expiration worker started', {
    queue: QUEUE_NAME,
    interval_ms: env.EXPIRATION_INTERVAL_MS,
    batch_size: env.EXPIRATION_BATCH_SIZE,
  });

  const shutdown = async (signal) => {
    logger.info('Expiration worker shutting down', { signal });
    await Promise.allSettled([
      worker.close(),
      queue.close(),
      workerConnection.quit(),
      queueConnection.quit(),
      closePool(),
    ]);
    logger.info('Expiration worker stopped');
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  return { queue, worker };
}

if (require.main === module) {
  startWorker().catch((err) => {
    logger.error('Failed to start expiration worker', { error: err.message });
    process.exit(1);
  });
}

module.exports = { startWorker, QUEUE_NAME, JOB_NAME };
