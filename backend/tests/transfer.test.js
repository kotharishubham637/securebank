'use strict';

const { api, createUser, deposit, transfer, balanceOf, dbBalance, countRows, uuid, pool } = require('./helpers');

afterAll(() => pool.end());

async function fundedPair(amount = '100.00') {
  const a = await createUser();
  const b = await createUser();
  await deposit(a, amount);
  return { a, b };
}

describe('POST /api/transactions/transfer', () => {
  it('moves money, writes one transaction and a debit + credit ledger pair', async () => {
    const { a, b } = await fundedPair();
    const res = await transfer(a, b.account.accountNumber, '40.50', undefined, { description: 'Rent' });
    expect(res.status).toBe(201);
    expect(res.body.data.balance).toBe('59.50');
    expect(res.body.data.transaction).toMatchObject({ type: 'TRANSFER', direction: 'DEBIT', amount: '40.50' });
    expect(res.body.data.transaction.counterpartyAccountNumber).toBe(b.account.accountNumber);

    expect(await balanceOf(a)).toBe('59.50');
    expect(await balanceOf(b)).toBe('40.50');

    const txId = res.body.data.transaction.id;
    expect(await countRows('ledger_entries', 'transaction_id = ?', [txId])).toBe(2);
    expect(await countRows('ledger_entries', "transaction_id = ? AND entry_type = 'DEBIT' AND account_id = ?", [txId, a.account.id])).toBe(1);
    expect(await countRows('ledger_entries', "transaction_id = ? AND entry_type = 'CREDIT' AND account_id = ?", [txId, b.account.id])).toBe(1);

    // The recipient sees it as a credit, with the sender's account number only.
    const seen = await api().get(`/api/transactions/${txId}`).set(b.auth());
    expect(seen.body.data.transaction).toMatchObject({ direction: 'CREDIT', counterpartyAccountNumber: a.account.accountNumber });
    expect(JSON.stringify(seen.body)).not.toContain(a.email);
  });

  it('rejects a transfer larger than the balance (insufficient balance)', async () => {
    const { a, b } = await fundedPair('10.00');
    const res = await transfer(a, b.account.accountNumber, '10.01');
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INSUFFICIENT_FUNDS');
    expect(await balanceOf(a)).toBe('10.00');
    expect(await balanceOf(b)).toBe('0.00');
    expect(await countRows('transactions', "transaction_type = 'TRANSFER' AND from_account_id = ?", [a.account.id])).toBe(0);
  });

  it('rejects unknown recipients, self-transfers and malformed account numbers', async () => {
    const { a } = await fundedPair();
    expect((await transfer(a, '999999999999', '5')).status).toBe(404);
    expect((await transfer(a, a.account.accountNumber, '5')).status).toBe(400);
    expect((await transfer(a, '12345', '5')).status).toBe(400);
    expect(await balanceOf(a)).toBe('100.00');
  });

  it("cannot send from someone else's account (IDOR)", async () => {
    const { a, b } = await fundedPair();
    const mallory = await createUser();
    const res = await transfer(mallory, mallory.account.accountNumber === b.account.accountNumber ? a.account.accountNumber : b.account.accountNumber, '10', undefined, {
      fromAccountId: a.account.id,
    });
    expect(res.status).toBe(404);
    expect(await balanceOf(a)).toBe('100.00');
  });
});

describe('idempotency (duplicate requests)', () => {
  it('replays the original response for a repeated key without moving money twice', async () => {
    const { a, b } = await fundedPair();
    const key = uuid();
    const first = await transfer(a, b.account.accountNumber, '25.00', key);
    const second = await transfer(a, b.account.accountNumber, '25.00', key);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.headers['idempotent-replayed']).toBe('true');
    expect(second.body.data.transaction.id).toBe(first.body.data.transaction.id);
    expect(await balanceOf(a)).toBe('75.00');
    expect(await balanceOf(b)).toBe('25.00');
    expect(await countRows('transactions', 'from_account_id = ?', [a.account.id])).toBe(1);
  });

  it('treats equivalent amounts ("25" vs "25.00") as the same request', async () => {
    const { a, b } = await fundedPair();
    const key = uuid();
    await transfer(a, b.account.accountNumber, '25', key);
    const again = await transfer(a, b.account.accountNumber, '25.00', key);
    expect(again.status).toBe(200);
    expect(await balanceOf(a)).toBe('75.00');
  });

  it('rejects reuse of a key with a different payload (422)', async () => {
    const { a, b } = await fundedPair();
    const key = uuid();
    await transfer(a, b.account.accountNumber, '10.00', key);
    const res = await transfer(a, b.account.accountNumber, '20.00', key);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await balanceOf(a)).toBe('90.00');
  });

  it('applies a deposit only once for a repeated key', async () => {
    const u = await createUser();
    const key = uuid();
    await deposit(u, '10.00', key);
    await deposit(u, '10.00', key);
    expect(await balanceOf(u)).toBe('10.00');
  });

  it('processes simultaneous duplicates exactly once', async () => {
    const { a, b } = await fundedPair();
    const key = uuid();
    const results = await Promise.all(Array.from({ length: 8 }, () => transfer(a, b.account.accountNumber, '10.00', key)));
    expect(results.every((r) => [200, 201].includes(r.status))).toBe(true);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await balanceOf(a)).toBe('90.00');
    expect(await balanceOf(b)).toBe('10.00');
  });

  it('allows a retry with the same key after a failed (rolled back) attempt', async () => {
    const { a, b } = await fundedPair('5.00');
    const key = uuid();
    expect((await transfer(a, b.account.accountNumber, '10.00', key)).status).toBe(422);
    await deposit(a, '10.00');
    expect((await transfer(a, b.account.accountNumber, '10.00', key)).status).toBe(201);
  });
});

describe('concurrent transfers', () => {
  it('never overdraws: 10 parallel transfers of 20 from a balance of 100', async () => {
    const { a, b } = await fundedPair('100.00');
    const results = await Promise.all(Array.from({ length: 10 }, () => transfer(a, b.account.accountNumber, '20.00')));
    expect(results.filter((r) => r.status === 201)).toHaveLength(5);
    expect(results.filter((r) => r.status === 422)).toHaveLength(5);
    expect(await dbBalance(a.account.id)).toBe('0.00');
    expect(await dbBalance(b.account.id)).toBe('100.00');
  });

  it('does not deadlock on opposite-direction transfers and conserves total money', async () => {
    const a = await createUser();
    const b = await createUser();
    await deposit(a, '500.00');
    await deposit(b, '500.00');

    const jobs = [];
    for (let i = 0; i < 15; i += 1) {
      jobs.push(transfer(a, b.account.accountNumber, '7.00'));
      jobs.push(transfer(b, a.account.accountNumber, '3.00'));
    }
    const results = await Promise.all(jobs);
    expect(results.every((r) => r.status === 201)).toBe(true);

    const balA = await dbBalance(a.account.id);
    const balB = await dbBalance(b.account.id);
    expect(balA).toBe(String((500 - 15 * 7 + 15 * 3).toFixed(2)));
    expect(balB).toBe(String((500 + 15 * 7 - 15 * 3).toFixed(2)));
    expect(Number(balA) + Number(balB)).toBe(1000);
  });
});

describe('database rollback', () => {
  const transactionModel = require('../src/models/transactionModel');

  afterEach(() => jest.restoreAllMocks());

  it('rolls back balances, transaction row and idempotency key if the credit ledger write fails', async () => {
    const { a, b } = await fundedPair('100.00');
    const original = transactionModel.insertLedgerEntry;
    let calls = 0;
    jest.spyOn(transactionModel, 'insertLedgerEntry').mockImplementation((...args) => {
      calls += 1;
      if (calls === 2) return Promise.reject(new Error('simulated failure after debit entry'));
      return original(...args);
    });

    const key = uuid();
    const res = await transfer(a, b.account.accountNumber, '60.00', key);
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toMatch(/simulated|sql|stack/i); // no internals leaked

    expect(await dbBalance(a.account.id)).toBe('100.00');
    expect(await dbBalance(b.account.id)).toBe('0.00');
    expect(await countRows('transactions', "transaction_type = 'TRANSFER' AND from_account_id = ?", [a.account.id])).toBe(0);
    expect(await countRows('ledger_entries', "account_id IN (?, ?) AND entry_type = 'DEBIT'", [a.account.id, b.account.id])).toBe(0);
    expect(await countRows('idempotency_keys', 'idempotency_key = ?', [key])).toBe(0);

    // With the fault removed, the same key succeeds.
    jest.restoreAllMocks();
    expect((await transfer(a, b.account.accountNumber, '60.00', key)).status).toBe(201);
    expect(await dbBalance(a.account.id)).toBe('40.00');
    expect(await dbBalance(b.account.id)).toBe('60.00');
  });

  it('rolls back a deposit if recording the ledger entry fails', async () => {
    const u = await createUser();
    jest.spyOn(transactionModel, 'insertLedgerEntry').mockRejectedValue(new Error('boom'));
    const res = await deposit(u, '10.00');
    expect(res.status).toBe(500);
    jest.restoreAllMocks();
    expect(await dbBalance(u.account.id)).toBe('0.00');
    expect(await countRows('transactions', 'to_account_id = ?', [u.account.id])).toBe(0);
  });
});

describe('immutability and constraints enforced by the database', () => {
  it('refuses UPDATE and DELETE on transactions and ledger entries', async () => {
    const { a, b } = await fundedPair();
    const res = await transfer(a, b.account.accountNumber, '10.00');
    const txId = res.body.data.transaction.id;
    await expect(pool.execute('UPDATE transactions SET amount = 1 WHERE id = ?', [txId])).rejects.toThrow(/immutable/);
    await expect(pool.execute('DELETE FROM transactions WHERE id = ?', [txId])).rejects.toThrow(/immutable/);
    await expect(pool.execute('UPDATE ledger_entries SET amount = 1 WHERE transaction_id = ?', [txId])).rejects.toThrow(/immutable/);
    await expect(pool.execute('DELETE FROM ledger_entries WHERE transaction_id = ?', [txId])).rejects.toThrow(/immutable/);
  });

  it('refuses a negative balance even if application code were bypassed', async () => {
    const u = await createUser();
    await expect(pool.execute('UPDATE accounts SET balance = -1 WHERE id = ?', [u.account.id])).rejects.toThrow();
  });
});
