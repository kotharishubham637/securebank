'use strict';

const express = require('express');
const helmet = require('helmet');
const routes = require('./routes');
const { apiLimiter } = require('./middleware/rateLimit');
const { corsMiddleware, requireHttps, requestLogger } = require('./middleware/security');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');

const app = express();

app.disable('x-powered-by');
// Exactly one trusted proxy hop (the Nginx container), so req.ip and rate limits use the real client IP.
app.set('trust proxy', 1);

app.use(helmet()); // security headers (HSTS, nosniff, frameguard, ...)
app.use(corsMiddleware);
app.use(requestLogger);
app.use(requireHttps);
app.use(express.json({ limit: '10kb' }));
app.use('/api', apiLimiter);
app.use('/api', routes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
