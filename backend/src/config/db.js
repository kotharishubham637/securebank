'use strict';

const mysql = require('mysql2/promise');
const config = require('./env');

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: config.db.connectionLimit,
  queueLimit: 0,
  charset: 'utf8mb4',
  // Keep DECIMAL values as strings so they never pass through JS floats.
  decimalNumbers: false,
  supportBigNumbers: true,
  bigNumberStrings: true,
  dateStrings: false,
  timezone: 'Z',
  enableKeepAlive: true,
});

const RETRYABLE = new Set(['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT']);
const MAX_ATTEMPTS = 3;

/**
 * Runs `work(conn)` inside a database transaction. Commits on success and
 * rolls back on any thrown error. Deadlocks are retried a few times because
 * InnoDB may pick one transaction as the victim under heavy contention.
 */
async function withTransaction(work) {
  let attempt = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    attempt += 1;
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const result = await work(conn);
      await conn.commit();
      return result;
    } catch (err) {
      try {
        await conn.rollback();
      } catch (_) {
        /* connection is already unusable; nothing more to do */
      }
      if (RETRYABLE.has(err.code) && attempt < MAX_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, 25 * attempt));
        continue;
      }
      throw err;
    } finally {
      conn.release();
    }
  }
}

async function waitForDatabase({ retries = 30, delayMs = 2000 } = {}) {
  for (let i = 1; i <= retries; i += 1) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (err) {
      if (i === retries) throw err;
      // eslint-disable-next-line no-console
      console.log(
        JSON.stringify({ level: 'warn', msg: 'database not ready, retrying', attempt: i })
      );
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

module.exports = { pool, withTransaction, waitForDatabase };
