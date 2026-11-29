'use strict';

const { AppError } = require('../utils/errors');
const logger = require('../utils/logger');

function notFoundHandler(_req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', 'Resource not found'));
}

/**
 * Single place where errors become HTTP responses. Only AppError messages are
 * shown to clients; everything else is logged server-side and replaced by a
 * generic 500 so internals (SQL, stack traces, credentials) never leak.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    const body = { success: false, error: { code: err.code, message: err.message } };
    if (err.details) body.error.details = err.details;
    return res.status(err.status).json(body);
  }

  // body-parser errors (malformed JSON, payload too large)
  if (err.type === 'entity.parse.failed') {
    return res
      .status(400)
      .json({ success: false, error: { code: 'INVALID_JSON', message: 'Malformed JSON body' } });
  }
  if (err.type === 'entity.too.large') {
    return res
      .status(413)
      .json({ success: false, error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body too large' } });
  }
  if (err.message === 'CORS_NOT_ALLOWED') {
    return res
      .status(403)
      .json({ success: false, error: { code: 'CORS_NOT_ALLOWED', message: 'Origin not allowed' } });
  }

  logger.error('unhandled error', {
    path: req.path,
    method: req.method,
    errorName: err.name,
    errorCode: err.code,
    errorMessage: err.message,
  });
  return res.status(500).json({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
  });
}

module.exports = { errorHandler, notFoundHandler };
