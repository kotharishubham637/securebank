'use strict';

const { z } = require('zod');
const { isValidAmount } = require('./money');

// Strip control characters (incl. newlines/tabs) from free text.
// eslint-disable-next-line no-control-regex
const stripControl = (s) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

const idParam = z.string().regex(/^\d{1,18}$/, 'Must be a numeric id');

const amount = z
  .union([z.string(), z.number()])
  .refine(isValidAmount, 'Amount must be a positive number with at most 2 decimal places (max 1,000,000.00)');

const description = z
  .string()
  .max(255)
  .transform(stripControl)
  .optional()
  .transform((v) => (v ? v : undefined));

const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{7,20}$/, 'Invalid phone number')
  .optional()
  .or(z.literal('').transform(() => undefined));

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters') // bcrypt only uses the first 72 bytes
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/[0-9]/, 'Password must contain a digit');

const email = z.string().trim().toLowerCase().max(190).pipe(z.email('Invalid email address'));

const fullName = z
  .string()
  .transform(stripControl)
  .pipe(z.string().min(2, 'Name must be at least 2 characters').max(120));

const schemas = {
  register: { body: z.object({ fullName, email, password, phone }) },
  login: {
    body: z.object({ email, password: z.string().min(1).max(72) }),
  },
  updateProfile: { body: z.object({ fullName, phone }) },
  accountId: { params: z.object({ id: idParam }) },
  transactionId: { params: z.object({ id: idParam }) },
  deposit: {
    body: z.object({ amount, accountId: idParam.optional(), description }),
  },
  withdraw: {
    body: z.object({ amount, accountId: idParam.optional(), description }),
  },
  transfer: {
    body: z.object({
      amount,
      toAccountNumber: z.string().trim().regex(/^\d{12}$/, 'Account number must be 12 digits'),
      fromAccountId: idParam.optional(),
      description,
    }),
  },
  history: {
    query: z.object({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      type: z.enum(['DEPOSIT', 'WITHDRAWAL', 'TRANSFER']).optional(),
    }),
  },
};

module.exports = schemas;
