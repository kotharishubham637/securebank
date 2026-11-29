'use strict';

const config = require('./config/env');
const app = require('./app');
const { pool, waitForDatabase } = require('./config/db');
const logger = require('./utils/logger');

async function main() {
  await waitForDatabase();
  const server = app.listen(config.port, '0.0.0.0', () => {
    logger.info('SecureBank API listening', { port: config.port, env: config.nodeEnv });
  });

  let closing = false;
  const shutdown = (signal) => {
    if (closing) return;
    closing = true;
    logger.info('shutting down', { signal });
    server.close(async () => {
      await pool.end().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.error('fatal startup error', { errorMessage: err.message });
  process.exit(1);
});
