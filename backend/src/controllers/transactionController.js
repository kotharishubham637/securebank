'use strict';

const transactionService = require('../services/transactionService');

function send(res, result) {
  const { replayed, ...data } = result;
  if (replayed) res.set('Idempotent-Replayed', 'true');
  res.status(replayed ? 200 : 201).json({ success: true, data });
}

exports.deposit = async (req, res) => {
  send(res, await transactionService.deposit(req.user.id, req.validated.body, req.idempotencyKey, req.ip));
};

exports.withdraw = async (req, res) => {
  send(res, await transactionService.withdraw(req.user.id, req.validated.body, req.idempotencyKey, req.ip));
};

exports.transfer = async (req, res) => {
  send(res, await transactionService.transfer(req.user.id, req.validated.body, req.idempotencyKey, req.ip));
};

exports.history = async (req, res) => {
  const data = await transactionService.history(req.user.id, req.validated.query);
  res.json({ success: true, data });
};

exports.getById = async (req, res) => {
  const transaction = await transactionService.getById(req.user.id, req.validated.params.id);
  res.json({ success: true, data: { transaction } });
};
