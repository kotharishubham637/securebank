'use strict';

const authService = require('../services/authService');

exports.register = async (req, res) => {
  const data = await authService.register(req.validated.body, req.ip);
  res.status(201).json({ success: true, data });
};

exports.login = async (req, res) => {
  const data = await authService.login(req.validated.body, req.ip);
  res.json({ success: true, data });
};

exports.getProfile = async (req, res) => {
  const user = await authService.getProfile(req.user.id);
  res.json({ success: true, data: { user } });
};

exports.updateProfile = async (req, res) => {
  const user = await authService.updateProfile(req.user.id, req.validated.body, req.ip);
  res.json({ success: true, data: { user } });
};
