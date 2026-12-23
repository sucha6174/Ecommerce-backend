class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message, details = null, code = 'BAD_REQUEST') {
    return new AppError(message, 400, code, details);
  }

  static notFound(message, code = 'NOT_FOUND') {
    return new AppError(message, 404, code);
  }

  static conflict(message, details = null, code = 'CONFLICT') {
    return new AppError(message, 409, code, details);
  }

  static unprocessable(message, details = null, code = 'UNPROCESSABLE_ENTITY') {
    return new AppError(message, 422, code, details);
  }
}

module.exports = AppError;
