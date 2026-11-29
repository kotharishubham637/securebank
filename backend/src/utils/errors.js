'use strict';

/** An error whose message is safe to show to API clients. */
class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

module.exports = {
  AppError,
  badRequest: (code, msg, details) => new AppError(400, code, msg, details),
  unauthorized: (code, msg) => new AppError(401, code, msg),
  forbidden: (code, msg) => new AppError(403, code, msg),
  notFound: (code, msg) => new AppError(404, code, msg),
  conflict: (code, msg) => new AppError(409, code, msg),
  unprocessable: (code, msg) => new AppError(422, code, msg),
};
