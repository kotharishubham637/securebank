import { useState } from 'react';
import { txApi } from '../api/client';
import { useToast } from '../context/ToastContext';
import { useAccount } from '../hooks/useAccount';
import { useIdempotencyKey } from '../hooks/useIdempotencyKey';
import Field from '../components/Field';
import { PageLoader, SubmitButton } from '../components/Spinner';
import { decimalGreater, errorMessage, formatMoney, validateAmount } from '../utils/format';

const CONFIG = {
  deposit: {
    title: 'Deposit money',
    subtitle: 'Add funds to your account. (Demo money only.)',
    button: 'Deposit',
    call: txApi.deposit,
    success: (amt) => `Deposited ${amt} successfully`,
  },
  withdraw: {
    title: 'Withdraw money',
    subtitle: 'Take funds out of your account.',
    button: 'Withdraw',
    call: txApi.withdraw,
    success: (amt) => `Withdrew ${amt} successfully`,
  },
};

export default function MoneyForm({ kind }) {
  const cfg = CONFIG[kind];
  const toast = useToast();
  const { account, setAccount, loading: accLoading, error: accError } = useAccount();
  const key = useIdempotencyKey();
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (accLoading) return <PageLoader />;
  if (accError || !account) return <div className="card text-sm text-red-700">{accError || 'No account found.'}</div>;

  const onSubmit = async (ev) => {
    ev.preventDefault();
    let problem = validateAmount(amount);
    if (!problem && kind === 'withdraw' && decimalGreater(amount, account.balance)) {
      problem = 'Amount exceeds your available balance';
    }
    setError(problem);
    if (problem) return;

    setLoading(true);
    try {
      const result = await cfg.call({ amount: amount.trim(), description: description.trim() || undefined }, key.current());
      setAccount((a) => ({ ...a, balance: result.balance }));
      toast.success(cfg.success(formatMoney(result.transaction.amount, account.currency)));
      setAmount('');
      setDescription('');
      key.renew(); // success: the next submission is a new operation
    } catch (err) {
      toast.error(errorMessage(err));
      // Keep the key after network failures/5xx so a retry cannot double-apply;
      // a definitive 4xx rejection means nothing happened, so start fresh.
      if (err.response && err.response.status < 500) key.renew();
    } finally {
      setLoading(false);
    }
  };

  const onAmountChange = (e) => {
    setAmount(e.target.value);
    setError('');
    key.renew(); // different contents => different operation
  };

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{cfg.title}</h1>
        <p className="text-sm text-slate-500">{cfg.subtitle}</p>
      </div>

      <div className="card bg-slate-50">
        <p className="text-sm text-slate-500">Current balance</p>
        <p className="text-2xl font-bold">{formatMoney(account.balance, account.currency)}</p>
      </div>

      <form onSubmit={onSubmit} noValidate className="card space-y-5">
        <Field id="amount" label={`Amount (${account.currency})`} error={error} hint="Up to 2 decimal places. Maximum 1,000,000.00 per transaction.">
          <input id="amount" inputMode="decimal" autoComplete="off" placeholder="0.00" className={`input ${error ? 'input-error' : ''}`} value={amount} onChange={onAmountChange} />
        </Field>
        <Field id="description" label="Note (optional)">
          <input id="description" maxLength={255} className="input" value={description} onChange={(e) => { setDescription(e.target.value); key.renew(); }} />
        </Field>
        <SubmitButton loading={loading}>{cfg.button}</SubmitButton>
      </form>
    </div>
  );
}
