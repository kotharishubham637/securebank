'use strict';

const { api, pool } = require('./helpers');

afterAll(() => pool.end());

describe('CORS', () => {
  it('allows same-origin browser requests (Origin host equals Host)', async () => {
    const res = await api().get('/api/health').set('Host', 'bank.test:8080').set('Origin', 'http://bank.test:8080');
    expect(res.status).toBe(200);
  });

  it('allows requests with no Origin header (curl, server-to-server)', async () => {
    expect((await api().get('/api/health')).status).toBe(200);
  });

  it('rejects an unlisted cross-origin request', async () => {
    const res = await api().get('/api/health').set('Host', 'bank.test').set('Origin', 'https://evil.example');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CORS_NOT_ALLOWED');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('does not let a look-alike host pass as same-origin', async () => {
    const res = await api().get('/api/health').set('Host', 'bank.test').set('Origin', 'http://bank.test.evil.example');
    expect(res.status).toBe(403);
  });
});

describe('response hardening', () => {
  it('sends Helmet security headers and hides the framework', async () => {
    const res = await api().get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['strict-transport-security']).toBeDefined();
  });

  it('returns JSON 404s and never leaks stack traces', async () => {
    const res = await api().get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\.js/);
  });

  it('rejects malformed JSON and oversized bodies', async () => {
    const bad = await api().post('/api/auth/login').set('Content-Type', 'application/json').send('{oops');
    expect(bad.status).toBe(400);
    const big = await api().post('/api/auth/login').send({ email: 'a@b.co', password: 'x'.repeat(20000) });
    expect(big.status).toBe(413);
  });
});
