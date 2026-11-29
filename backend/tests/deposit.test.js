'use strict';

const { api, createUser, deposit, balanceOf, countRows, pool } = require('./helpers');

afterAll(() => pool.end());

describe('POST /api/transactions/deposit', () => {
  it('credits the account, records the transaction and a ledger entry', async () => {
    const u = await createUser();
    const res = await deposit(u, '125.50', undefined, { description: 'Salary' });
    expect(res.status).toBe(201);
    expect(res.body.data.balance).toBe('125.50');
    expect(res.body.data.transaction).toMatchObject({
      type: 'DEPOSIT',
      direction: 'CREDIT',
      amount: '125.50',
      status: 'COMPLETED',
      description: 'Salary',
    });
    expect(await balanceOf(u)).toBe('125.50');
    expect(await countRows('ledger_entries', "account_id = ? AND entry_type = 'CREDIT'", [u.account.id])).toBe(1);
  });

  it('uses exact decimal arithmetic (0.1 + 0.2 = 0.30)', async () => {
    const u = await createUser();
    await deposit(u, '0.10');
    const res = await deposit(u, '0.20');
    expect(res.body.data.balance).toBe('0.30');
  });

  it('accepts JSON numbers but never loses precision', async () => {
    const u = await createUser();
    const res = await deposit(u, 19.99);
    expect(res.body.data.balance).toBe('19.99');
  });

  it.each([
    ['zero', '0'],
    ['negative', '-5'],
    ['too many decimals', '1.234'],
    ['exponent notation', '1e3'],
    ['text', 'abc'],
    ['over the per-transaction limit', '1000000.01'],
    ['null', null],
  ])('rejects %s amount', async (_label, amount) => {
    const u = await createUser();
    const res = await deposit(u, amount);
    expect(res.status).toBe(400);
    expect(await balanceOf(u)).toBe('0.00');
  });

  it('requires authentication', async () => {
    const res = await api().post('/api/transactions/deposit').set('Idempotency-Key', 'abcdefgh-1234').send({ amount: '5' });
    expect(res.status).toBe(401);
  });

  it('requires an Idempotency-Key header', async () => {
    const u = await createUser();
    const res = await api().post('/api/transactions/deposit').set(u.auth()).send({ amount: '5' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it("cannot deposit into another user's account (IDOR)", async () => {
    const alice = await createUser();
    const mallory = await createUser();
    const res = await deposit(mallory, '10', undefined, { accountId: alice.account.id });
    expect(res.status).toBe(404);
    expect(await balanceOf(alice)).toBe('0.00');
  });
});
