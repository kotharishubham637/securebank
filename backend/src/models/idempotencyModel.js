'use strict';

/**
 * Claims an idempotency key inside the caller's database transaction.
 *
 * Because the claim row is inserted in the same transaction as the money
 * movement, the key only becomes visible if (and when) the operation commits.
 * Two concurrent requests with the same key serialize on the unique index:
 * the loser waits for the winner to commit and then replays the stored response.
 */
async function claim(conn, { userId, key, requestHash }) {
  try {
    await conn.execute(
      'INSERT INTO idempotency_keys (user_id, idempotency_key, request_hash) VALUES (?, ?, ?)',
      [userId, key, requestHash]
    );
    return { created: true };
  } catch (err) {
    if (err.code !== 'ER_DUP_ENTRY') throw err;
    // Plain (non-locking) read on purpose: the duplicate-key error above only returns once the
    // winning transaction has committed, and the row is never changed after that. Upgrading the
    // shared lock taken by the failed INSERT to FOR UPDATE would make N concurrent duplicates deadlock.
    const [rows] = await conn.execute(
      `SELECT request_hash, response_data FROM idempotency_keys
       WHERE user_id = ? AND idempotency_key = ?`,
      [userId, key]
    );
    const row = rows[0];
    return {
      created: false,
      requestHash: row ? row.request_hash : null,
      response: row ? row.response_data : null,
    };
  }
}

async function complete(conn, { userId, key, response }) {
  await conn.execute(
    'UPDATE idempotency_keys SET response_data = ? WHERE user_id = ? AND idempotency_key = ?',
    [JSON.stringify(response), userId, key]
  );
}

module.exports = { claim, complete };
