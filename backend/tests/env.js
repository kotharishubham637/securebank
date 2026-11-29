'use strict';

// Loaded by Jest before every test file. Defaults match docker-compose.test.yml;
// override any of them by exporting the variable before running `npm test`.
process.env.NODE_ENV = 'test';
process.env.DB_HOST = process.env.DB_HOST || '127.0.0.1';
process.env.DB_PORT = process.env.DB_PORT || '3307';
process.env.DB_USER = process.env.DB_USER || 'bankuser';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'testpass';
process.env.DB_NAME = process.env.DB_NAME || 'securebank_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret-test-secret-123';
process.env.BCRYPT_ROUNDS = process.env.BCRYPT_ROUNDS || '4';
