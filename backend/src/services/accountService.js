'use strict';

const accountModel = require('../models/accountModel');
const { notFound } = require('../utils/errors');

async function listForUser(userId) {
  const rows = await accountModel.findByUserId(userId);
  return rows.map(accountModel.serialize);
}

async function getBalance(userId) {
  const rows = await accountModel.findByUserId(userId);
  return rows.map((a) => ({
    accountId: String(a.id),
    accountNumber: a.account_number,
    balance: a.balance,
    currency: a.currency,
  }));
}

/**
 * IDOR protection: an account that exists but belongs to someone else is
 * reported exactly like one that does not exist.
 */
async function getOwnedAccount(userId, accountId) {
  const row = await accountModel.findById(accountId);
  if (!row || String(row.user_id) !== String(userId)) {
    throw notFound('ACCOUNT_NOT_FOUND', 'Account not found');
  }
  return row;
}

/** Resolves the account an operation applies to: the given one (if owned) or the user's primary. */
async function resolveOwnedAccount(userId, accountId) {
  if (accountId) return getOwnedAccount(userId, accountId);
  const rows = await accountModel.findByUserId(userId);
  if (rows.length === 0) throw notFound('ACCOUNT_NOT_FOUND', 'Account not found');
  return rows[0];
}

async function getById(userId, accountId) {
  return accountModel.serialize(await getOwnedAccount(userId, accountId));
}

module.exports = { listForUser, getBalance, getById, getOwnedAccount, resolveOwnedAccount };
