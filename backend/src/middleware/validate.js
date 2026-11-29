'use strict';

const { badRequest } = require('../utils/errors');

/**
 * Validates req.body / req.query / req.params against zod schemas and stores the
 * parsed (and therefore sanitized, type-coerced) values on req.validated.
 * Unknown keys are stripped by the schemas.
 */
function validate(schemas) {
  return (req, _res, next) => {
    const validated = {};
    const details = [];
    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part] ?? {});
      if (result.success) {
        validated[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          details.push({ field: [part === 'body' ? '' : part, ...issue.path].filter(Boolean).join('.'), message: issue.message });
        }
      }
    }
    if (details.length) {
      return next(badRequest('VALIDATION_ERROR', 'Request validation failed', details));
    }
    req.validated = validated;
    return next();
  };
}

module.exports = validate;
