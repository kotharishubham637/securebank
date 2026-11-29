'use strict';

const crypto = require('crypto');
const request = require('supertest');
const app = require('../src/app');
const { pool } = require('../src/config/db');

const PASSWORD = 'Passw0rd!test';

const uuid = () => crypto.randomUUID();
const api = () => request(app);

/** Registers a unique user and returns { token, user, account, auth() }. */
async function createUser(overrides = {}) {
  const email = `user_${crypto.randomBytes(6).toString('hex')}@example.com`;
  const res = await api()
    .post('/api/auth/register')
    .send({ fullName: 'Test User', email, password: PASSWORD, ...overrides });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  const { token, user, account } = res.body.data;
  return { token, user, account, email, auth: () => ({ Authorization: `Bearer ${token}` }) };
}

const deposit = (u, amount, key = uuid(), extra = {}) =>
  api().post('/api/transactions/deposit').set(u.auth()).set('Idempotency-Key', key).send({ amount, ...extra });

const withdraw = (u, amount, key = uuid(), extra = {}) =>
  api().post('/api/transactions/withdraw').set(u.auth()).set('Idempotency-Key', key).send({ amount, ...extra });

const transfer = (u, toAccountNumber, amount, key = uuid(), extra = {}) =>
  api()
    .post('/api/transactions/transfer')
    .set(u.auth())
    .set('Idempotency-Key', key)
    .send({ toAccountNumber, amount, ...extra });

async function balanceOf(u) {
  const res = await api().get('/api/accounts/balance').set(u.auth());
  return res.body.data.balances[0].balance;
}

async function dbBalance(accountId) {
  const [rows] = await pool.execute('SELECT balance FROM accounts WHERE id = ?', [accountId]);
  return rows[0].balance;
}

async function countRows(table, where, params) {
  const [rows] = await pool.execute(`SELECT COUNT(*) AS c FROM ${table} WHERE ${where}`, params);
  return Number(rows[0].c);
}

module.exports = { api, createUser, deposit, withdraw, transfer, balanceOf, dbBalance, countRows, uuid, pool, PASSWORD };
