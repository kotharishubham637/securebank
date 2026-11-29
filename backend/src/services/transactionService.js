'use strict';

const crypto = require('crypto');
const { withTransaction } = require('../config/db');
const accountModel = require('../models/accountModel');
const transactionModel = require('../models/transactionModel');
const idempotencyModel = require('../models/idempotencyModel');
const accountService = require('./accountService');
const audit = require('./auditService');
const { parseAmount, fromDb, toMoney, MAX_BALANCE } = require('../utils/money');
const { AppError, badRequest, notFound, unprocessable, conflict } = require('../utils/errors');

const insufficientFunds = () =>
  new AppError(422, 'INSUFFICIENT_FUNDS', 'Insufficient balance for this transaction');

/* ------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* ------------------------------------------------------------------------- */

function fingerprint(parts) {
  return crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

/**
 * Runs a money-moving operation exactly once per (user, idempotency key).
 * Claim -> work -> store response, all inside one database transaction.
 */
async function runIdempotent({ userId, key, requestHash, work }) {
  return withTransaction(async (conn) => {
    const claim = await idempotencyModel.claim(conn, { userId, key, requestHash });

    if (!claim.created) {
      if (claim.requestHash !== requestHash) {
        throw unprocessable(
          'IDEMPOTENCY_KEY_REUSED',
          'This Idempotency-Key was already used with a different request'
        );
      }
      if (!claim.response) {
        throw conflict('REQUEST_IN_PROGRESS', 'A request with this key is still being processed');
      }
      return { replayed: true, data: claim.response };
    }

    const data = await work(conn);
    await idempotencyModel.complete(conn, { userId, key, response: data });
    return { replayed: false, data };
  });
}

function assertUsable(account, label) {
  if (!account) throw notFound('ACCOUNT_NOT_FOUND', `${label} account not found`);
  if (account.status !== 'ACTIVE') {
    throw new AppError(422, 'ACCOUNT_NOT_ACTIVE', `${label} account is not active`);
  }
}

function assertWithinMaxBalance(newBalance) {
  if (newBalance.gt(MAX_BALANCE)) {
    throw unprocessable('BALANCE_LIMIT_EXCEEDED', 'Resulting balance exceeds the maximum allowed');
  }
}

async function record(conn, { type, fromAccountId, toAccountId, amount, description, entries }) {
  const referenceId = crypto.randomUUID();
  const transactionId = await transactionModel.insert(conn, {
    referenceId,
    type,
    fromAccountId,
    toAccountId,
    amount,
    description,
  });
  for (const entry of entries) {
    await transactionModel.insertLedgerEntry(conn, {
      transactionId,
      accountId: entry.accountId,
      entryType: entry.entryType,
      amount,
    });
  }
  return transactionId;
}

async function loadSerialized(conn, transactionId, accountIds) {
  const row = await transactionModel.findById(transactionId, conn);
  return transactionModel.serialize(row, accountIds);
}

function respond(result) {
  return { replayed: result.replayed, ...result.data };
}

/* ------------------------------------------------------------------------- */
/* Deposit                                                                    */
/* ------------------------------------------------------------------------- */

async function deposit(userId, { amount, accountId, description }, idempotencyKey, ip) {
  const amt = parseAmount(amount); // 1-2: authenticated by middleware, amount validated
  const account = await accountService.resolveOwnedAccount(userId, accountId);

  const result = await runIdempotent({
    userId,
    key: idempotencyKey,
    requestHash: fingerprint({ op: 'deposit', account: String(account.id), amount: toMoney(amt), description: description || null }),
    work: async (conn) => {
      // 3-4: transaction is open (withTransaction); lock the account row.
      const [locked] = await accountModel.lockByIds(conn, [account.id]);
      assertUsable(locked, 'Destination');
      if (String(locked.user_id) !== String(userId)) throw notFound('ACCOUNT_NOT_FOUND', 'Account not found');

      // 5: increase the balance using decimal arithmetic.
      const newBalance = fromDb(locked.balance).plus(amt);
      assertWithinMaxBalance(newBalance);
      await accountModel.updateBalance(conn, locked.id, toMoney(newBalance));

      // 6: record the transaction and its ledger entry.
      const txId = await record(conn, {
        type: 'DEPOSIT',
        toAccountId: locked.id,
        amount: toMoney(amt),
        description,
        entries: [{ accountId: locked.id, entryType: 'CREDIT' }],
      });
      return {
        transaction: await loadSerialized(conn, txId, [locked.id]),
        balance: toMoney(newBalance),
      };
    }, // 7: withTransaction commits when work resolves
  });

  if (!result.replayed) {
    await audit.record('DEPOSIT', { userId, ip, details: { transactionId: result.data.transaction.id, amount: toMoney(amt) } });
  }
  return respond(result);
}

/* ------------------------------------------------------------------------- */
/* Withdrawal                                                                 */
/* ------------------------------------------------------------------------- */

async function withdraw(userId, { amount, accountId, description }, idempotencyKey, ip) {
  const amt = parseAmount(amount);
  const account = await accountService.resolveOwnedAccount(userId, accountId);

  let result;
  try {
    result = await runIdempotent({
      userId,
      key: idempotencyKey,
      requestHash: fingerprint({ op: 'withdraw', account: String(account.id), amount: toMoney(amt), description: description || null }),
      work: async (conn) => {
        const [locked] = await accountModel.lockByIds(conn, [account.id]); // lock row
        assertUsable(locked, 'Source');
        if (String(locked.user_id) !== String(userId)) throw notFound('ACCOUNT_NOT_FOUND', 'Account not found');

        const current = fromDb(locked.balance);
        if (current.lt(amt)) throw insufficientFunds(); // verify sufficient balance
        const newBalance = current.minus(amt); // deduct
        await accountModel.updateBalance(conn, locked.id, toMoney(newBalance));

        const txId = await record(conn, {
          type: 'WITHDRAWAL',
          fromAccountId: locked.id,
          amount: toMoney(amt),
          description,
          entries: [{ accountId: locked.id, entryType: 'DEBIT' }],
        });
        return {
          transaction: await loadSerialized(conn, txId, [locked.id]),
          balance: toMoney(newBalance),
        };
      },
    });
  } catch (err) {
    if (err.code === 'INSUFFICIENT_FUNDS') {
      await audit.record('WITHDRAWAL_REJECTED', { userId, ip, details: { reason: err.code, amount: toMoney(amt) } });
    }
    throw err;
  }

  if (!result.replayed) {
    await audit.record('WITHDRAWAL', { userId, ip, details: { transactionId: result.data.transaction.id, amount: toMoney(amt) } });
  }
  return respond(result);
}

/* ------------------------------------------------------------------------- */
/* Transfer                                                                   */
/* ------------------------------------------------------------------------- */

async function transfer(userId, { amount, toAccountNumber, fromAccountId, description }, idempotencyKey, ip) {
  const amt = parseAmount(amount);

  // 1-3: sender is authenticated; resolve both accounts and do a fast pre-check.
  const from = await accountService.resolveOwnedAccount(userId, fromAccountId);
  const to = await accountModel.findByAccountNumber(toAccountNumber);
  if (!to) throw notFound('RECIPIENT_NOT_FOUND', 'Recipient account not found');
  if (String(to.id) === String(from.id)) {
    throw badRequest('SAME_ACCOUNT', 'Cannot transfer to the same account');
  }
  if (to.currency !== from.currency) {
    throw unprocessable('CURRENCY_MISMATCH', 'Cross-currency transfers are not supported');
  }
  // Non-authoritative early exit; the balance is re-verified under the row lock below.
  if (fromDb(from.balance).lt(amt)) {
    await audit.record('TRANSFER_REJECTED', { userId, ip, details: { reason: 'INSUFFICIENT_FUNDS', amount: toMoney(amt) } });
    throw insufficientFunds();
  }

  let result;
  try {
    result = await runIdempotent({
      userId,
      key: idempotencyKey,
      requestHash: fingerprint({ op: 'transfer', from: String(from.id), to: String(to.id), amount: toMoney(amt), description: description || null }),
      work: async (conn) => {
        // 4-5: transaction is open; lock BOTH rows in ascending id order.
        const locked = await accountModel.lockByIds(conn, [from.id, to.id]);
        const lockedFrom = locked.find((a) => String(a.id) === String(from.id));
        const lockedTo = locked.find((a) => String(a.id) === String(to.id));
        assertUsable(lockedFrom, 'Source');
        assertUsable(lockedTo, 'Destination');
        if (String(lockedFrom.user_id) !== String(userId)) throw notFound('ACCOUNT_NOT_FOUND', 'Account not found');

        // Authoritative balance check with the rows locked.
        const senderBalance = fromDb(lockedFrom.balance);
        if (senderBalance.lt(amt)) throw insufficientFunds();
        const newSender = senderBalance.minus(amt); // 6: deduct from sender
        const newRecipient = fromDb(lockedTo.balance).plus(amt); // 7: add to recipient
        assertWithinMaxBalance(newRecipient);

        await accountModel.updateBalance(conn, lockedFrom.id, toMoney(newSender));
        await accountModel.updateBalance(conn, lockedTo.id, toMoney(newRecipient));

        // 8: one transaction, two ledger entries (debit + credit).
        const txId = await record(conn, {
          type: 'TRANSFER',
          fromAccountId: lockedFrom.id,
          toAccountId: lockedTo.id,
          amount: toMoney(amt),
          description,
          entries: [
            { accountId: lockedFrom.id, entryType: 'DEBIT' },
            { accountId: lockedTo.id, entryType: 'CREDIT' },
          ],
        });
        return {
          transaction: await loadSerialized(conn, txId, [lockedFrom.id]),
          balance: toMoney(newSender),
        };
      }, // 9: commit on success; 10: any thrown error => full rollback
    });
  } catch (err) {
    if (err.code === 'INSUFFICIENT_FUNDS') {
      await audit.record('TRANSFER_REJECTED', { userId, ip, details: { reason: err.code, amount: toMoney(amt) } });
    }
    throw err;
  }

  if (!result.replayed) {
    await audit.record('TRANSFER', { userId, ip, details: { transactionId: result.data.transaction.id, amount: toMoney(amt), to: toAccountNumber } });
  }
  return respond(result);
}

/* ------------------------------------------------------------------------- */
/* Reads                                                                      */
/* ------------------------------------------------------------------------- */

async function history(userId, { page, limit, type }) {
  const accounts = await accountModel.findByUserId(userId);
  const ids = accounts.map((a) => String(a.id));
  const { rows, total } = await transactionModel.listForAccounts(ids, {
    limit,
    offset: (page - 1) * limit,
    type,
  });
  return {
    items: rows.map((r) => transactionModel.serialize(r, ids)),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

async function getById(userId, transactionId) {
  const accounts = await accountModel.findByUserId(userId);
  const ids = accounts.map((a) => String(a.id));
  const row = await transactionModel.findById(transactionId);
  const involved =
    row &&
    ((row.from_account_id !== null && ids.includes(String(row.from_account_id))) ||
      (row.to_account_id !== null && ids.includes(String(row.to_account_id))));
  // Someone else's transaction looks identical to a missing one (no IDOR / enumeration).
  if (!involved) throw notFound('TRANSACTION_NOT_FOUND', 'Transaction not found');
  return transactionModel.serialize(row, ids);
}

module.exports = { deposit, withdraw, transfer, history, getById };
