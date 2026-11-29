// Money arrives from the API as exact decimal strings (e.g. "1234.50").
// It is formatted with string operations only - never converted to a JS float.
const SYMBOLS = { USD: '$', EUR: '€', GBP: '£', INR: '₹' };

export function formatMoney(value, currency = 'USD') {
  if (value === null || value === undefined || value === '') return '—';
  const str = String(value);
  const negative = str.startsWith('-');
  const [intPart, frac = '00'] = str.replace('-', '').split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const symbol = SYMBOLS[currency] ?? `${currency} `;
  return `${negative ? '-' : ''}${symbol}${grouped}.${frac.padEnd(2, '0').slice(0, 2)}`;
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatAccountNumber(n) {
  return n ? String(n).replace(/(\d{4})(?=\d)/g, '$1 ') : '';
}

// Mirrors the server rule: positive, at most 2 decimals, up to 1,000,000.00.
// The server remains the source of truth; this only gives instant feedback.
const AMOUNT_RE = /^(0|[1-9]\d{0,15})(\.\d{1,2})?$/;
export function validateAmount(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return 'Enter an amount';
  if (!AMOUNT_RE.test(s)) return 'Use a positive number with at most 2 decimal places';
  const [i, f = ''] = s.split('.');
  const cents = BigInt(i) * 100n + BigInt(f.padEnd(2, '0'));
  if (cents <= 0n) return 'Amount must be greater than zero';
  if (cents > 100000000n) return 'Amount cannot exceed 1,000,000.00 per transaction';
  return '';
}

// Exact comparison of two decimal strings (a > b), without floats.
export function decimalGreater(a, b) {
  const toCents = (s) => {
    const [i, f = ''] = String(s).split('.');
    return BigInt(i) * 100n + BigInt(f.padEnd(2, '0').slice(0, 2));
  };
  return toCents(a) > toCents(b);
}

// crypto.randomUUID needs a secure context (HTTPS/localhost); getRandomValues does not.
export function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const b = globalThis.crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0'));
  return `${h.slice(0, 4).join('')}-${h.slice(4, 6).join('')}-${h.slice(6, 8).join('')}-${h.slice(8, 10).join('')}-${h.slice(10).join('')}`;
}

export function errorMessage(err) {
  const apiErr = err?.response?.data?.error;
  if (apiErr?.details?.length) return apiErr.details.map((d) => d.message).join('. ');
  if (apiErr?.message) return apiErr.message;
  if (err?.code === 'ERR_NETWORK') return 'Cannot reach the server. Please try again.';
  return 'Something went wrong. Please try again.';
}
