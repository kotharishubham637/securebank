'use strict';

const PLACEHOLDER_SECRETS = new Set([
  'replace_with_strong_secret',
  'change_me',
  'secret',
  'changeme',
]);

function intFromEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`Environment variable ${name} must be a positive integer`);
  }
  return n;
}

function load() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';
  const isTest = nodeEnv === 'test';

  const required = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME', 'JWT_SECRET'];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (isProd && (jwtSecret.length < 32 || PLACEHOLDER_SECRETS.has(jwtSecret))) {
    throw new Error(
      'JWT_SECRET must be a random value of at least 32 characters in production. ' +
        'Generate one with: openssl rand -hex 48'
    );
  }

  return Object.freeze({
    nodeEnv,
    isProd,
    isTest,
    port: intFromEnv('PORT', 5000),
    db: Object.freeze({
      host: process.env.DB_HOST,
      port: intFromEnv('DB_PORT', 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      connectionLimit: intFromEnv('DB_POOL_SIZE', 10),
    }),
    jwt: Object.freeze({
      secret: jwtSecret,
      expiresIn: process.env.JWT_EXPIRES_IN || '1h',
    }),
    // bcrypt cost factor. 12 is a sensible default; tests lower it for speed.
    bcryptRounds: intFromEnv('BCRYPT_ROUNDS', isTest ? 4 : 12),
    // Comma separated list of allowed browser origins. Empty = same-origin only.
    corsOrigins: (process.env.CORS_ORIGIN || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    // When true, requests that did not arrive over HTTPS (per X-Forwarded-Proto) are rejected.
    forceHttps: process.env.FORCE_HTTPS === 'true',
    rateLimitDisabled: isTest || process.env.RATE_LIMIT_DISABLED === 'true',
    // Educational limits.
    limits: Object.freeze({
      maxTransactionAmount: '1000000.00',
      maxBalance: '9999999999999.99',
    }),
  });
}

module.exports = load();
