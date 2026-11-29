'use strict';

const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { unauthorized } = require('../utils/errors');

/** Requires a valid `Authorization: Bearer <jwt>` header and sets req.user = { id }. */
function authenticate(req, _res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(unauthorized('AUTH_REQUIRED', 'Authentication required'));
  }
  try {
    // The algorithm is pinned so a token can never select a weaker one (e.g. "none").
    const payload = jwt.verify(token, config.jwt.secret, { algorithms: ['HS256'] });
    if (!payload.sub || !/^\d+$/.test(String(payload.sub))) {
      return next(unauthorized('INVALID_TOKEN', 'Invalid or expired token'));
    }
    req.user = { id: String(payload.sub) };
    return next();
  } catch (_err) {
    return next(unauthorized('INVALID_TOKEN', 'Invalid or expired token'));
  }
}

function signToken(userId) {
  return jwt.sign({ sub: String(userId) }, config.jwt.secret, {
    algorithm: 'HS256',
    expiresIn: config.jwt.expiresIn,
  });
}

module.exports = { authenticate, signToken };
