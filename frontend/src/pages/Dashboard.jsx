import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { txApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useAccount } from '../hooks/useAccount';
import { PageLoader } from '../components/Spinner';
import TransactionTable from '../components/TransactionTable';
import { errorMessage, formatAccountNumber, formatDateTime, formatMoney } from '../utils/format';

function ActionLink({ to, label }) {
  return (
    <Link to={to} className="btn btn-secondary flex-1 !px-3">
      {label}
    </Link>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const { account, loading: accLoading, error: accError } = useAccount();
  const [recent, setRecent] = useState([]);
  const [txLoading, setTxLoading] = useState(true);

  useEffect(() => {
    txApi
      .history({ page: 1, limit: 5 })
      .then((d) => setRecent(d.items))
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => setTxLoading(false));
  }, [toast]);

  if (accLoading) return <PageLoader />;
  if (accError || !account) {
    return <div className="card text-sm text-red-700">{accError || 'No account found.'}</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Hello, {user.fullName.split(' ')[0]}</h1>
        <p className="text-sm text-slate-500">Here is an overview of your account.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl bg-gradient-to-br from-indigo-600 to-indigo-800 p-6 text-white shadow-lg lg:col-span-2">
          <p className="text-sm text-indigo-100">Available balance</p>
          <p className="mt-2 text-4xl font-bold tracking-tight">{formatMoney(account.balance, account.currency)}</p>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-indigo-100">
            <span>{account.accountType === 'SAVINGS' ? 'Savings' : 'Checking'} account</span>
            <span className="font-mono tracking-wider">{formatAccountNumber(account.accountNumber)}</span>
          </div>
        </div>

        <div className="card">
          <h2 className="text-sm font-semibold text-slate-500">Account details</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">Status</dt><dd className="font-medium text-emerald-600">{account.status.charAt(0) + account.status.slice(1).toLowerCase()}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Currency</dt><dd className="font-medium">{account.currency}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Opened</dt><dd className="font-medium">{formatDateTime(account.createdAt).split(',').slice(0, 2).join(',')}</dd></div>
          </dl>
        </div>
      </div>

      <div className="flex gap-3">
        <ActionLink to="/deposit" label="Deposit" />
        <ActionLink to="/withdraw" label="Withdraw" />
        <ActionLink to="/transfer" label="Transfer" />
      </div>

      <div className="card">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Recent transactions</h2>
          <Link to="/history" className="text-sm font-semibold text-indigo-600 hover:text-indigo-700">View all</Link>
        </div>
        {txLoading ? <PageLoader /> : <TransactionTable items={recent} emptyText="No transactions yet — make your first deposit to get started." />}
      </div>
    </div>
  );
}
