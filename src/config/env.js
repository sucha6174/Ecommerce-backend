const dotenv = require('dotenv');
const { z } = require('zod');

dotenv.config();

const booleanFromString = (defaultVal) =>
  z
    .string()
    .optional()
    .transform((val) => {
      if (val === undefined || val === '') return defaultVal;
      return val.toLowerCase() === 'true' || val === '1';
    });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8080),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  PG_POOL_MAX: z.coerce.number().int().positive().max(100).default(20),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  RESERVATION_TTL_MINUTES: z.coerce.number().int().positive().max(1440).default(15),
  EXPIRATION_INTERVAL_MS: z.coerce.number().int().min(1000).default(60000),
  EXPIRATION_BATCH_SIZE: z.coerce.number().int().min(1).max(5000).default(200),
  RUN_MIGRATIONS_ON_START: booleanFromString(true),
  RUN_SEED_ON_START: booleanFromString(false),
  CORS_ORIGIN: z.string().default('*'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(200),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

let cachedEnv = null;

function loadEnv() {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

function resetEnvCache() {
  cachedEnv = null;
}

module.exports = { loadEnv, resetEnvCache };
