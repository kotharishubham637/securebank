'use strict';

const auditModel = require('../models/auditModel');
const logger = require('../utils/logger');

/**
 * Writes an audit record to the append-only audit_logs table and to the
 * structured application log. Audit failures must never break the user's
 * request, so errors are logged and swallowed.
 */
async function record(action, { userId, details, ip } = {}) {
  logger.info('audit', { action, userId, ip, details });
  try {
    await auditModel.insert({ userId, action, details, ip });
  } catch (err) {
    logger.error('audit write failed', { action, errorMessage: err.message });
  }
}

module.exports = { record };
