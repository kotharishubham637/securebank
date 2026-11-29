'use strict';

const { badRequest } = require('../utils/errors');

/**
 * Financial POSTs must carry an `Idempotency-Key` header (8-100 chars from
 * [A-Za-z0-9_-], e.g. a UUID). Retrying with the same key never repeats the
 * money movement.
 */
function requireIdempotencyKey(req, _res, next) {
  const key = req.get('Idempotency-Key');
  if (!key) {
    return next(badRequest('IDEMPOTENCY_KEY_REQUIRED', 'The Idempotency-Key header is required'));
  }
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(key)) {
    return next(
      badRequest(
        'IDEMPOTENCY_KEY_INVALID',
        'Idempotency-Key must be 8-100 characters: letters, digits, "-" or "_"'
      )
    );
  }
  req.idempotencyKey = key;
  return next();
}

module.exports = requireIdempotencyKey;
