'use strict';

const Decimal = require('decimal.js');
const config = require('../config/env');
const { badRequest } = require('./errors');

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

// Up to 16 integer digits, at most 2 decimal places, no leading zeros, no exponent.
const AMOUNT_RE = /^(0|[1-9]\d{0,15})(\.\d{1,2})?$/;

const MAX_TX = new Decimal(config.limits.maxTransactionAmount);
const MAX_BALANCE = new Decimal(config.limits.maxBalance);

/** Returns the canonical string form of an amount, or null if it is not a plain decimal. */
function normalizeInput(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    return String(input);
  }
  if (typeof input === 'string') return input.trim();
  return null;
}

function isValidAmount(input) {
  const s = normalizeInput(input);
  if (s === null || !AMOUNT_RE.test(s)) return false;
  const d = new Decimal(s);
  return d.gt(0) && d.lte(MAX_TX);
}

/** Parses user input into a Decimal or throws a 400. Never uses parseFloat. */
function parseAmount(input) {
  const s = normalizeInput(input);
  if (s === null || !AMOUNT_RE.test(s)) {
    throw badRequest(
      'INVALID_AMOUNT',
      'Amount must be a positive number with at most 2 decimal places'
    );
  }
  const d = new Decimal(s);
  if (d.lte(0)) throw badRequest('INVALID_AMOUNT', 'Amount must be greater than zero');
  if (d.gt(MAX_TX)) {
    throw badRequest(
      'AMOUNT_TOO_LARGE',
      `Amount must not exceed ${MAX_TX.toFixed(2)} per transaction`
    );
  }
  return d;
}

const fromDb = (value) => new Decimal(value);
const toMoney = (d) => d.toFixed(2);

module.exports = { Decimal, parseAmount, isValidAmount, fromDb, toMoney, MAX_BALANCE };
