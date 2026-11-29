'use strict';

const { pool } = require('../config/db');

async function insert(conn, { referenceId, type, fromAccountId, toAccountId, amount, description }) {
  const [res] = await conn.execute(
    `INSERT INTO transactions
       (reference_id, transaction_type, from_account_id, to_account_id, amount, status, description)
     VALUES (?, ?, ?, ?, ?, 'COMPLETED', ?)`,
    [referenceId, type, fromAccountId || null, toAccountId || null, amount, description || null]
  );
  return res.insertId;
}

async function insertLedgerEntry(conn, { transactionId, accountId, entryType, amount }) {
  const [res] = await conn.execute(
    'INSERT INTO ledger_entries (transaction_id, account_id, entry_type, amount) VALUES (?, ?, ?, ?)',
    [transactionId, accountId, entryType, amount]
  );
  return res.insertId;
}

const SELECT_WITH_ACCOUNTS = `
  SELECT t.*, fa.account_number AS from_account_number, ta.account_number AS to_account_number
  FROM transactions t
  LEFT JOIN accounts fa ON fa.id = t.from_account_id
  LEFT JOIN accounts ta ON ta.id = t.to_account_id`;

async function findById(id, conn = pool) {
  const [rows] = await conn.execute(`${SELECT_WITH_ACCOUNTS} WHERE t.id = ?`, [id]);
  return rows[0] || null;
}

/**
 * Lists transactions touching any of the user's accounts. The caller passes
 * the user's own account ids, so a user can never see another user's rows.
 * `query` (client-side escaped) is used because MySQL prepared statements
 * reject numeric LIMIT/OFFSET placeholders on some 8.0 releases.
 */
async function listForAccounts(accountIds, { limit, offset, type }) {
  if (accountIds.length === 0) return { rows: [], total: 0 };
  const typeClause = type ? 'AND t.transaction_type = ?' : '';
  const where = `(t.from_account_id IN (?) OR t.to_account_id IN (?)) ${typeClause}`;
  const filterParams = type ? [accountIds, accountIds, type] : [accountIds, accountIds];

  const [rows] = await pool.query(
    `${SELECT_WITH_ACCOUNTS} WHERE ${where} ORDER BY t.id DESC LIMIT ? OFFSET ?`,
    [...filterParams, limit, offset]
  );
  const [[{ total }]] = await pool.query(
    `SELECT COUNT(*) AS total FROM transactions t WHERE ${where}`,
    filterParams
  );
  return { rows, total: Number(total) };
}

/**
 * Serializes a transaction from the point of view of the requesting user.
 * Only counterparty account numbers are exposed - never names or emails.
 */
function serialize(row, userAccountIds = []) {
  if (!row) return null;
  const mine = new Set(userAccountIds.map(String));
  const fromMine = row.from_account_id !== null && mine.has(String(row.from_account_id));
  const toMine = row.to_account_id !== null && mine.has(String(row.to_account_id));

  let direction = 'NONE';
  if (fromMine && toMine) direction = 'INTERNAL';
  else if (fromMine) direction = 'DEBIT';
  else if (toMine) direction = 'CREDIT';

  const counterparty =
    direction === 'DEBIT'
      ? row.to_account_number
      : direction === 'CREDIT'
        ? row.from_account_number
        : null;

  return {
    id: String(row.id),
    referenceId: row.reference_id,
    type: row.transaction_type,
    direction,
    amount: row.amount,
    status: row.status,
    description: row.description,
    fromAccountNumber: fromMine ? row.from_account_number : null,
    toAccountNumber: toMine ? row.to_account_number : null,
    counterpartyAccountNumber: counterparty,
    createdAt: row.created_at,
  };
}

module.exports = { insert, insertLedgerEntry, findById, listForAccounts, serialize };
