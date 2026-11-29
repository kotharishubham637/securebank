'use strict';

const crypto = require('crypto');
const bcrypt = require('bcrypt');
const config = require('../config/env');
const { withTransaction } = require('../config/db');
const userModel = require('../models/userModel');
const accountModel = require('../models/accountModel');
const { signToken } = require('../middleware/auth');
const audit = require('./auditService');
const { conflict, unauthorized, notFound } = require('../utils/errors');

// Compared against when the email is unknown so login timing does not reveal
// which emails are registered.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', config.bcryptRounds);

function generateAccountNumber() {
  // 12 digits, cryptographically random, never starting with 0.
  return String(crypto.randomInt(100000000000, 1000000000000));
}

async function register({ fullName, email, password, phone }, ip) {
  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);

  const { userId, accountId } = await withTransaction(async (conn) => {
    let userId;
    try {
      userId = await userModel.create(conn, { fullName, email, passwordHash, phone });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        throw conflict('EMAIL_TAKEN', 'An account with this email already exists');
      }
      throw err;
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const accountId = await accountModel.create(conn, {
          userId,
          accountNumber: generateAccountNumber(),
        });
        return { userId, accountId };
      } catch (err) {
        if (err.code !== 'ER_DUP_ENTRY') throw err; // account number collision: retry
      }
    }
    throw new Error('Could not allocate a unique account number');
  });

  await audit.record('USER_REGISTERED', { userId, ip, details: { accountId: String(accountId) } });

  const user = userModel.serialize(await userModel.findById(userId));
  const account = accountModel.serialize(await accountModel.findById(accountId));
  return { user, account, token: signToken(userId) };
}

async function login({ email, password }, ip) {
  const row = await userModel.findByEmail(email);
  const ok = await bcrypt.compare(password, row ? row.password_hash : DUMMY_HASH);
  if (!row || !ok) {
    await audit.record('LOGIN_FAILED', { ip, details: { email } });
    throw unauthorized('INVALID_CREDENTIALS', 'Invalid email or password');
  }
  await audit.record('LOGIN_SUCCEEDED', { userId: row.id, ip });
  return { user: userModel.serialize(row), token: signToken(row.id) };
}

async function getProfile(userId) {
  const row = await userModel.findById(userId);
  if (!row) throw notFound('USER_NOT_FOUND', 'User not found');
  return userModel.serialize(row);
}

async function updateProfile(userId, { fullName, phone }, ip) {
  const row = await userModel.updateProfile(userId, { fullName, phone });
  if (!row) throw notFound('USER_NOT_FOUND', 'User not found');
  await audit.record('PROFILE_UPDATED', { userId, ip });
  return userModel.serialize(row);
}

module.exports = { register, login, getProfile, updateProfile };
