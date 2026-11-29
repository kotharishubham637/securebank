'use strict';

const { createUser, deposit, withdraw, balanceOf, countRows, pool, api } = require('./helpers');

afterAll(() => pool.end());

describe('POST /api/transactions/withdraw', () => {
  it('debits the account and records a DEBIT ledger entry', async () => {
    const u = await createUser();
    await deposit(u, '100.00');
    const res = await withdraw(u, '30.25');
    expect(res.status).toBe(201);
    expect(res.body.data.balance).toBe('69.75');
    expect(res.body.data.transaction).toMatchObject({ type: 'WITHDRAWAL', direction: 'DEBIT', amount: '30.25' });
    expect(await countRows('ledger_entries', "account_id = ? AND entry_type = 'DEBIT'", [u.account.id])).toBe(1);
  });

  it('allows withdrawing the exact balance down to zero', async () => {
    const u = await createUser();
    await deposit(u, '50.00');
    const res = await withdraw(u, '50.00');
    expect(res.status).toBe(201);
    expect(await balanceOf(u)).toBe('0.00');
  });

  it('rejects overdrafts and leaves no trace (insufficient balance)', async () => {
    const u = await createUser();
    await deposit(u, '20.00');
    const res = await withdraw(u, '20.01');
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INSUFFICIENT_FUNDS');
    expect(await balanceOf(u)).toBe('20.00');
    expect(await countRows('transactions', 'from_account_id = ?', [u.account.id])).toBe(0);
  });

  it('rejects invalid amounts', async () => {
    const u = await createUser();
    await deposit(u, '10');
    for (const bad of ['0', '-1', '1.999', 'NaN']) {
      const res = await withdraw(u, bad);
      expect(res.status).toBe(400);
    }
    expect(await balanceOf(u)).toBe('10.00');
  });

  it("cannot withdraw from another user's account (IDOR)", async () => {
    const alice = await createUser();
    const mallory = await createUser();
    await deposit(alice, '100');
    const res = await withdraw(mallory, '10', undefined, { accountId: alice.account.id });
    expect(res.status).toBe(404);
    expect(await balanceOf(alice)).toBe('100.00');
  });

  it('prevents overdraft under concurrent withdrawals', async () => {
    const u = await createUser();
    await deposit(u, '100.00');
    const results = await Promise.all(Array.from({ length: 10 }, () => withdraw(u, '30.00')));
    const ok = results.filter((r) => r.status === 201).length;
    const rejected = results.filter((r) => r.status === 422).length;
    expect(ok).toBe(3);
    expect(rejected).toBe(7);
    expect(await balanceOf(u)).toBe('10.00');
  });
});

describe('account and transaction access control', () => {
  it("hides other users' accounts and transactions", async () => {
    const alice = await createUser();
    const bob = await createUser();
    const dep = await deposit(alice, '40');
    const txId = dep.body.data.transaction.id;

    expect((await api().get(`/api/accounts/${alice.account.id}`).set(bob.auth())).status).toBe(404);
    expect((await api().get(`/api/transactions/${txId}`).set(bob.auth())).status).toBe(404);
    expect((await api().get(`/api/accounts/${alice.account.id}`).set(alice.auth())).status).toBe(200);
    expect((await api().get(`/api/transactions/${txId}`).set(alice.auth())).status).toBe(200);
    expect((await api().get('/api/accounts/abc').set(alice.auth())).status).toBe(400);

    const hist = await api().get('/api/transactions/history').set(bob.auth());
    expect(hist.body.data.items).toHaveLength(0);
  });

  it('paginates and filters history', async () => {
    const u = await createUser();
    for (let i = 0; i < 3; i += 1) await deposit(u, '10');
    await withdraw(u, '5');
    const page = await api().get('/api/transactions/history?limit=2&page=1').set(u.auth());
    expect(page.body.data.items).toHaveLength(2);
    expect(page.body.data.pagination).toMatchObject({ total: 4, totalPages: 2 });
    expect(page.body.data.items[0].type).toBe('WITHDRAWAL'); // newest first
    const filtered = await api().get('/api/transactions/history?type=DEPOSIT').set(u.auth());
    expect(filtered.body.data.items).toHaveLength(3);
    expect((await api().get('/api/transactions/history?limit=1000').set(u.auth())).status).toBe(400);
  });
});
