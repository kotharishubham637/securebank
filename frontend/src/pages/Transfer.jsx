import { useState } from 'react';
import { Link } from 'react-router-dom';
import { txApi } from '../api/client';
import { useToast } from '../context/ToastContext';
import { useAccount } from '../hooks/useAccount';
import { useIdempotencyKey } from '../hooks/useIdempotencyKey';
import Field from '../components/Field';
import { PageLoader, Spinner } from '../components/Spinner';
import { decimalGreater, errorMessage, formatAccountNumber, formatMoney, validateAmount } from '../utils/format';

export default function Transfer() {
  const toast = useToast();
  const { account, setAccount, loading: accLoading, error: accError } = useAccount();
  const key = useIdempotencyKey();
  const [form, setForm] = useState({ to: '', amount: '', description: '' });
  const [errors, setErrors] = useState({});
  const [reviewing, setReviewing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [receipt, setReceipt] = useState(null);

  if (accLoading) return <PageLoader />;
  if (accError || !account) return <div className="card text-sm text-red-700">{accError || 'No account found.'}</div>;

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: '' }));
    setReviewing(false);
    key.renew();
  };

  const toDigits = form.to.replace(/\s+/g, '');

  const review = (ev) => {
    ev.preventDefault();
    const e = {};
    if (!/^\d{12}$/.test(toDigits)) e.to = 'Enter the 12-digit recipient account number';
    else if (toDigits === account.accountNumber) e.to = 'You cannot transfer to your own account';
    const amountProblem = validateAmount(form.amount);
    if (amountProblem) e.amount = amountProblem;
    else if (decimalGreater(form.amount, account.balance)) e.amount = 'Amount exceeds your available balance';
    setErrors(e);
    if (Object.keys(e).length === 0) setReviewing(true);
  };

  const confirm = async () => {
    setLoading(true);
    try {
      const result = await txApi.transfer(
        { toAccountNumber: toDigits, amount: form.amount.trim(), description: form.description.trim() || undefined },
        key.current()
      );
      setAccount((a) => ({ ...a, balance: result.balance }));
      setReceipt(result.transaction);
      toast.success('Transfer completed');
      setForm({ to: '', amount: '', description: '' });
      setReviewing(false);
      key.renew();
    } catch (err) {
      toast.error(errorMessage(err));
      setReviewing(false);
      if (err.response && err.response.status < 500) key.renew();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Transfer money</h1>
        <p className="text-sm text-slate-500">Send funds to another SecureBank customer by account number.</p>
      </div>

      <div className="card bg-slate-50">
        <p className="text-sm text-slate-500">Available balance</p>
        <p className="text-2xl font-bold">{formatMoney(account.balance, account.currency)}</p>
      </div>

      {receipt && (
        <div className="card border-emerald-200 bg-emerald-50" role="status">
          <h2 className="font-semibold text-emerald-800">Transfer completed</h2>
          <dl className="mt-3 space-y-1.5 text-sm text-emerald-900">
            <div className="flex justify-between"><dt>Amount</dt><dd className="font-semibold">{formatMoney(receipt.amount, account.currency)}</dd></div>
            <div className="flex justify-between"><dt>To account</dt><dd className="font-mono">{formatAccountNumber(receipt.counterpartyAccountNumber)}</dd></div>
            <div className="flex justify-between gap-4"><dt>Reference</dt><dd className="truncate font-mono text-xs">{receipt.referenceId}</dd></div>
          </dl>
          <Link to="/history" className="mt-3 inline-block text-sm font-semibold text-emerald-800 underline">View transactions</Link>
        </div>
      )}

      <form onSubmit={review} noValidate className="card space-y-5">
        <Field id="to" label="Recipient account number" error={errors.to}>
          <input id="to" inputMode="numeric" autoComplete="off" placeholder="1234 5678 9012" className={`input font-mono ${errors.to ? 'input-error' : ''}`} value={form.to} onChange={set('to')} />
        </Field>
        <Field id="amount" label={`Amount (${account.currency})`} error={errors.amount}>
          <input id="amount" inputMode="decimal" autoComplete="off" placeholder="0.00" className={`input ${errors.amount ? 'input-error' : ''}`} value={form.amount} onChange={set('amount')} />
        </Field>
        <Field id="description" label="Note (optional)">
          <input id="description" maxLength={255} className="input" value={form.description} onChange={set('description')} />
        </Field>

        {reviewing ? (
          <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
            <p className="text-sm text-indigo-900">
              Send <strong>{formatMoney(form.amount.trim().includes('.') ? form.amount.trim() : `${form.amount.trim()}.00`, account.currency)}</strong> to account{' '}
              <strong className="font-mono">{formatAccountNumber(toDigits)}</strong>?
            </p>
            <div className="flex gap-3">
              <button type="button" className="btn btn-secondary flex-1" onClick={() => setReviewing(false)} disabled={loading}>Edit</button>
              <button type="button" className="btn btn-primary flex-1" onClick={confirm} disabled={loading}>
                {loading && <Spinner className="h-4 w-4" />}
                Confirm transfer
              </button>
            </div>
          </div>
        ) : (
          <button type="submit" className="btn btn-primary w-full">Review transfer</button>
        )}
      </form>
    </div>
  );
}
