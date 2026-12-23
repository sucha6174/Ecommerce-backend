const logger = require('../config/logger');

function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found`,
      request_id: req.requestId || null,
    },
  });
}

function mapDatabaseError(err) {
  if (!err || !err.code) return null;

  switch (err.code) {
    case '23505':
      return {
        statusCode: 409,
        code: 'UNIQUE_VIOLATION',
        message: 'A record with that unique value already exists',
      };
    case '23503':
      return {
        statusCode: 400,
        code: 'FOREIGN_KEY_VIOLATION',
        message: 'Referenced record does not exist or is still in use',
      };
    case '23514':
      return {
        statusCode: 409,
        code: 'CONSTRAINT_VIOLATION',
        message: 'Database integrity constraint violated',
      };
    case '22P02':
      return {
        statusCode: 400,
        code: 'INVALID_INPUT_SYNTAX',
        message: 'Invalid identifier or parameter format',
      };
    case '40P01':
      return {
        statusCode: 409,
        code: 'DEADLOCK_RETRY',
        message: 'Transaction conflict detected; please retry the request',
      };
    default:
      return null;
  }
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  if (err && err.isOperational) {
    const body = {
      error: {
        code: err.code,
        message: err.message,
        request_id: req.requestId || null,
      },
    };
    if (err.details) body.error.details = err.details;
    return res.status(err.statusCode).json(body);
  }

  const mapped = mapDatabaseError(err);
  if (mapped) {
    logger.warn('Database constraint error', {
      request_id: req.requestId,
      pg_code: err.code,
      constraint: err.constraint || null,
    });
    return res.status(mapped.statusCode).json({
      error: {
        code: mapped.code,
        message: mapped.message,
        request_id: req.requestId || null,
      },
    });
  }

  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
        request_id: req.requestId || null,
      },
    });
  }

  logger.error('Unhandled server error', {
    request_id: req.requestId,
    error: err ? err.message : 'Unknown error',
    stack: process.env.NODE_ENV === 'production' ? undefined : err?.stack,
  });

  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected internal error occurred',
      request_id: req.requestId || null,
    },
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
