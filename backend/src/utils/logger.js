'use strict';

/**
 * Minimal structured (JSON-lines) logger. Callers must never pass passwords,
 * tokens, or full request bodies as metadata.
 */
function write(level, msg, meta) {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...meta });
  if (level === 'error') process.stderr.write(`${line}\n`);
  else process.stdout.write(`${line}\n`);
}

const silent = process.env.NODE_ENV === 'test' && process.env.TEST_LOGS !== 'true';

module.exports = {
  info: (msg, meta) => !silent && write('info', msg, meta),
  warn: (msg, meta) => !silent && write('warn', msg, meta),
  error: (msg, meta) => !silent && write('error', msg, meta),
};
