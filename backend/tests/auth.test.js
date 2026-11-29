'use strict';

const jwt = require('jsonwebtoken');
const { api, createUser, pool, PASSWORD } = require('./helpers');

afterAll(() => pool.end());

describe('POST /api/auth/register', () => {
  it('creates a user with a zero-balance account and never returns the password hash', async () => {
    const u = await createUser({ phone: '+1 555 123 4567' });
    expect(u.token).toEqual(expect.any(String));
    expect(u.account.balance).toBe('0.00');
    expect(u.account.accountNumber).toMatch(/^\d{12}$/);
    expect(JSON.stringify(u)).not.toMatch(/password/i);
  });

  it('rejects a duplicate email with 409', async () => {
    const u = await createUser();
    const res = await api().post('/api/auth/register').send({ fullName: 'Dup', email: u.email, password: PASSWORD });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it.each([
    ['weak password', { password: 'short' }],
    ['no uppercase', { password: 'alllowercase1' }],
    ['invalid email', { email: 'not-an-email' }],
    ['short name', { fullName: 'A' }],
  ])('rejects %s with 400', async (_label, bad) => {
    const res = await api()
      .post('/api/auth/register')
      .send({ fullName: 'Valid Name', email: 'valid@example.com', password: PASSWORD, ...bad });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with correct credentials', async () => {
    const u = await createUser();
    const res = await api().post('/api/auth/login').send({ email: u.email.toUpperCase(), password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.token).toEqual(expect.any(String));
  });

  it('returns the same generic 401 for wrong password and unknown email', async () => {
    const u = await createUser();
    const wrong = await api().post('/api/auth/login').send({ email: u.email, password: 'Wrong-pass1' });
    const unknown = await api().post('/api/auth/login').send({ email: 'nobody@example.com', password: 'Wrong-pass1' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });
});

describe('authentication guard', () => {
  it('rejects requests without a token', async () => {
    const res = await api().get('/api/auth/profile');
    expect(res.status).toBe(401);
  });

  it('rejects a garbage token', async () => {
    const res = await api().get('/api/auth/profile').set('Authorization', 'Bearer abc.def.ghi');
    expect(res.status).toBe(401);
  });

  it('rejects an expired token', async () => {
    const u = await createUser();
    const expired = jwt.sign({ sub: u.user.id }, process.env.JWT_SECRET, { expiresIn: -10 });
    const res = await api().get('/api/auth/profile').set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
  });

  it('rejects an unsigned (alg: none) token', async () => {
    const u = await createUser();
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: u.user.id })}.`;
    const res = await api().get('/api/auth/profile').set('Authorization', `Bearer ${none}`);
    expect(res.status).toBe(401);
  });

  it('rejects a token signed with another secret', async () => {
    const u = await createUser();
    const forged = jwt.sign({ sub: u.user.id }, 'some-other-secret-some-other-secret');
    const res = await api().get('/api/auth/profile').set('Authorization', `Bearer ${forged}`);
    expect(res.status).toBe(401);
  });
});

describe('profile', () => {
  it('returns and updates the profile', async () => {
    const u = await createUser();
    const get = await api().get('/api/auth/profile').set(u.auth());
    expect(get.status).toBe(200);
    expect(get.body.data.user.email).toBe(u.email);
    expect(get.body.data.user).not.toHaveProperty('passwordHash');

    const put = await api().put('/api/auth/profile').set(u.auth()).send({ fullName: 'New Name', phone: '+44 20 7946 0958' });
    expect(put.status).toBe(200);
    expect(put.body.data.user.fullName).toBe('New Name');
  });
});

describe('SQL injection attempts', () => {
  it('treats injection payloads as plain data', async () => {
    const res = await api().post('/api/auth/login').send({ email: "' OR '1'='1", password: "x' OR '1'='1" });
    expect(res.status).toBe(400); // fails email validation, never reaches SQL
    const res2 = await api().post('/api/auth/login').send({ email: "admin'--@example.com", password: "' OR 1=1 --" });
    expect([400, 401]).toContain(res2.status);
  });
});
