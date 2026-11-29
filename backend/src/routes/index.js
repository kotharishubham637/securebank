'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const requireIdempotencyKey = require('../middleware/idempotencyHeader');
const { authLimiter, financialLimiter } = require('../middleware/rateLimit');
const schemas = require('../utils/validators');
const authController = require('../controllers/authController');
const accountController = require('../controllers/accountController');
const transactionController = require('../controllers/transactionController');
const { pool } = require('../config/db');

const router = express.Router();

/* Health (no auth; used by container health checks) */
router.get(
  '/health',
  asyncHandler(async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  })
);

/* Auth */
const auth = express.Router();
auth.post('/register', authLimiter, validate(schemas.register), asyncHandler(authController.register));
auth.post('/login', authLimiter, validate(schemas.login), asyncHandler(authController.login));
auth.get('/profile', authenticate, asyncHandler(authController.getProfile));
auth.put('/profile', authenticate, validate(schemas.updateProfile), asyncHandler(authController.updateProfile));
router.use('/auth', auth);

/* Accounts */
const accounts = express.Router();
accounts.use(authenticate);
accounts.get('/', asyncHandler(accountController.list));
accounts.get('/balance', asyncHandler(accountController.balance)); // declared before /:id
accounts.get('/:id', validate(schemas.accountId), asyncHandler(accountController.getById));
router.use('/accounts', accounts);

/* Transactions */
const tx = express.Router();
tx.use(authenticate);
tx.post('/deposit', financialLimiter, requireIdempotencyKey, validate(schemas.deposit), asyncHandler(transactionController.deposit));
tx.post('/withdraw', financialLimiter, requireIdempotencyKey, validate(schemas.withdraw), asyncHandler(transactionController.withdraw));
tx.post('/transfer', financialLimiter, requireIdempotencyKey, validate(schemas.transfer), asyncHandler(transactionController.transfer));
tx.get('/history', validate(schemas.history), asyncHandler(transactionController.history)); // before /:id
tx.get('/:id', validate(schemas.transactionId), asyncHandler(transactionController.getById));
router.use('/transactions', tx);

module.exports = router;
