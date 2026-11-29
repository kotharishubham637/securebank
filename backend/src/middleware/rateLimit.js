'use strict';

const { rateLimit } = require('express-rate-limit');
const config = require('../config/env');

function limiter({ windowMs, limit, code, message }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => config.rateLimitDisabled,
    handler: (_req, res) =>
      res.status(429).json({ success: false, error: { code, message } }),
  });
}

// Whole API, per IP.
const apiLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  code: 'RATE_LIMITED',
  message: 'Too many requests, please try again later',
});

// Login / register, per IP: slows credential stuffing and brute force.
const authLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  code: 'AUTH_RATE_LIMITED',
  message: 'Too many authentication attempts, please try again later',
});

// Money movement, per IP.
const financialLimiter = limiter({
  windowMs: 60 * 1000,
  limit: 30,
  code: 'TRANSACTION_RATE_LIMITED',
  message: 'Too many transaction requests, please slow down',
});

module.exports = { apiLimiter, authLimiter, financialLimiter };
