'use strict';

const accountService = require('../services/accountService');

exports.list = async (req, res) => {
  const accounts = await accountService.listForUser(req.user.id);
  res.json({ success: true, data: { accounts } });
};

exports.balance = async (req, res) => {
  const balances = await accountService.getBalance(req.user.id);
  res.json({ success: true, data: { balances } });
};

exports.getById = async (req, res) => {
  const account = await accountService.getById(req.user.id, req.validated.params.id);
  res.json({ success: true, data: { account } });
};
