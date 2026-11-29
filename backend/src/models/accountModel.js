'use strict';

const { pool } = require('../config/db');

async function create(conn, { userId, accountNumber, accountType = 'CHECKING', currency = 'USD' }) {
  const [res] = await conn.execute(
    'INSERT INTO accounts (user_id, account_number, account_type, currency) VALUES (?, ?, ?, ?)',
    [userId, accountNumber, accountType, currency]
  );
  return res.insertId;
}

async function findByUserId(userId, conn = pool) {
  const [rows] = await conn.execute('SELECT * FROM accounts WHERE user_id = ? ORDER BY id ASC', [
    userId,
  ]);
  return rows;
}

async function findById(id, conn = pool) {
  const [rows] = await conn.execute('SELECT * FROM accounts WHERE id = ?', [id]);
  return rows[0] || null;
}

async function findByAccountNumber(accountNumber, conn = pool) {
  const [rows] = await conn.execute('SELECT * FROM accounts WHERE account_number = ?', [
    accountNumber,
  ]);
  return rows[0] || null;
}

/**
 * Locks the given account rows (SELECT ... FOR UPDATE) in ascending id order.
 * Always locking in the same order is what prevents deadlocks between two
 * transfers that touch the same pair of accounts in opposite directions.
 */
async function lockByIds(conn, ids) {
  const unique = [...new Set(ids.map(String))].sort((a, b) => {
    const x = BigInt(a);
    const y = BigInt(b);
    return x < y ? -1 : x > y ? 1 : 0;
  });
  const placeholders = unique.map(() => '?').join(', ');
  const [rows] = await conn.execute(
    `SELECT * FROM accounts WHERE id IN (${placeholders}) ORDER BY id ASC FOR UPDATE`,
    unique
  );
  return rows;
}

async function updateBalance(conn, id, newBalance) {
  const [res] = await conn.execute('UPDATE accounts SET balance = ? WHERE id = ?', [
    newBalance,
    id,
  ]);
  return res.affectedRows;
}

function serialize(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    accountNumber: row.account_number,
    accountType: row.account_type,
    balance: row.balance, // DECIMAL string, e.g. "125.50"
    currency: row.currency,
    status: row.status,
    createdAt: row.created_at,
  };
}

module.exports = {
  create,
  findByUserId,
  findById,
  findByAccountNumber,
  lockByIds,
  updateBalance,
  serialize,
};
