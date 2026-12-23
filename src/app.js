const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yamljs');
const { loadEnv } = require('./config/env');
const requestLogger = require('./middleware/requestLogger');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const routes = require('./routes');

function createApp() {
  const env = loadEnv();
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false, // Allow Swagger UI inline assets
    })
  );

  app.use(
    cors({
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',').map((o) => o.trim()),
    })
  );

  if (env.NODE_ENV !== 'test') {
    app.use(
      rateLimit({
        windowMs: env.RATE_LIMIT_WINDOW_MS,
        max: env.RATE_LIMIT_MAX_REQUESTS,
        standardHeaders: true,
        legacyHeaders: false,
      })
    );
  }

  app.use(express.json({ limit: '1mb' }));
  app.use(requestLogger);

  // Root metadata endpoint
  app.get('/', (_req, res) => {
    res.json({
      name: 'E-commerce Inventory & Dynamic Pricing API',
      version: '1.0.0',
      docs: '/api-docs',
      openapi: '/openapi.yaml',
      health: '/health',
    });
  });

  // OpenAPI / Swagger UI documentation
  const openApiPath = path.join(__dirname, 'docs', 'openapi.yaml');
  const openApiDocument = YAML.load(openApiPath);
  app.get('/openapi.yaml', (_req, res) => {
    res.sendFile(openApiPath);
  });
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));

  // Core API routes
  app.use('/', routes);

  // 404 & global error handling
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
