'use strict';

const cors = require('cors');
const config = require('../config/env');
const logger = require('../utils/logger');

/**
 * CORS is deny-by-default for *cross-origin* browser requests.
 *
 * Browsers attach an Origin header to same-origin POST/PUT requests as well, so
 * a request whose Origin host equals the Host it was sent to is the app talking
 * to itself (the normal case behind the bundled Nginx proxy) and is allowed.
 * Any other origin must be listed explicitly in CORS_ORIGIN (never "*").
 */
function originHost(origin) {
  try {
    return new URL(origin).host;
  } catch (_) {
    return null;
  }
}

const corsMiddleware = cors((req, cb) => {
  const origin = req.header('Origin');
  const allowed =
    !origin || // non-browser clients, same-origin GETs
    originHost(origin) === req.get('host') || // same-origin
    config.corsOrigins.includes(origin); // explicit allow-list
  if (!allowed) return cb(new Error('CORS_NOT_ALLOWED'));
  return cb(null, {
    origin: true,
    methods: ['GET', 'POST', 'PUT', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    exposedHeaders: ['Idempotent-Replayed'],
    maxAge: 600,
  });
});

/** Rejects plain-HTTP requests when FORCE_HTTPS=true (TLS terminated upstream). */
function requireHttps(req, res, next) {
  if (!config.forceHttps) return next();
  if (req.path === '/api/health') return next(); // container health checks use plain HTTP
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') return next();
  return res.status(426).json({
    success: false,
    error: { code: 'HTTPS_REQUIRED', message: 'HTTPS is required' },
  });
}

function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    logger.info('request', {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      ms: Number((process.hrtime.bigint() - start) / 1000000n),
      ip: req.ip,
      userId: req.user ? req.user.id : undefined,
    });
  });
  next();
}

module.exports = { corsMiddleware, requireHttps, requestLogger };
