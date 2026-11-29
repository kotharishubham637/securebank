'use strict';

const { pool } = require('../config/db');

async function insert({ userId, action, details, ip }) {
  await pool.execute(
    'INSERT INTO audit_logs (user_id, action, details, ip_address) VALUES (?, ?, ?, ?)',
    [userId || null, action, details ? JSON.stringify(details) : null, ip || null]
  );
}

module.exports = { insert };
