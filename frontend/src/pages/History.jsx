import { useCallback, useEffect, useState } from 'react';
import { txApi } from '../api/client';
import { useToast } from '../context/ToastContext';
import { PageLoader, Spinner } from '../components/Spinner';
import TransactionTable, { StatusBadge, describe } from '../components/TransactionTable';
import { errorMessage, formatAccountNumber, formatDateTime, formatMoney } from '../utils/format';

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'DEPOSIT', label: 'Deposits' },
  { value: 'WITHDRAWAL', label: 'Withdrawals' },
  { value: 'TRANSFER', label: 'Transfers' },
];
const PAGE_SIZE = 10;

function DetailModal({ id, onClose }) {
  const toast = useToast();
  const [tx, setTx] = useState(null);

  useEffect(() => {
    let cancelled = false;
    txApi
      .get(id)
      .then((t) => !cancelled && setTx(t))
      .catch((err) => {
        toast.error(errorMessage(err));
        onClose();
      });
    return () => {
      cancelled = true;
    };
  }, [id, toast, onClose]);

  const rows = tx && [
    ['Type', describe(tx)],
    ['Amount', formatMoney(tx.amount)],
    ['Status', <StatusBadge key="s" status={tx.status} />],
    ['Date', formatDateTime(tx.createdAt)],
    tx.fromAccountNumber && ['From (your account)', formatAccountNumber(tx.fromAccountNumber)],
    tx.toAccountNumber && ['To (your account)', formatAccountNumber(tx.toAccountNumber)],
    tx.counterpartyAccountNumber && [tx.direction === 'CREDIT' ? 'From account' : 'To account', formatAccountNumber(tx.counterpartyAccountNumber)],
    tx.description && ['Note', tx.description],
    ['Reference', <span key="r" className="break-all font-mono text-xs">{tx.referenceId}</span>],
  ].filter(Boolean);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/50 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Transaction details" onClick={onClose}>
      <div className="card w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Transaction details</h2>
          <button onClick={onClose} className="rounded p-1 text-slate-400 hover:text-slate-700" aria-label="Close">×</button>
        </div>
        {!tx ? (
          <div className="flex justify-center py-8"><Spinner className="h-6 w-6 text-indigo-600" /></div>
        ) : (
          <dl className="space-y-3 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-slate-500">{k}</dt>
                <dd className="text-right font-medium text-slate-800">{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}

export default function History() {
  const toast = useToast();
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    txApi
      .history({ page, limit: PAGE_SIZE, type: type || undefined })
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && toast.error(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [page, type, toast]);

  const closeModal = useCallback(() => setSelected(null), []);
  const pg = data?.pagination;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Transaction history</h1>
        <p className="text-sm text-slate-500">Every deposit, withdrawal and transfer on your account.</p>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by type">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            onClick={() => { setType(f.value); setPage(1); }}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${type === f.value ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="card">
        {loading && !data ? (
          <PageLoader />
        ) : (
          <div className={loading ? 'opacity-60 transition' : 'transition'}>
            <TransactionTable items={data?.items || []} onSelect={(tx) => setSelected(tx.id)} emptyText="No transactions match this filter." />
          </div>
        )}

        {pg && pg.total > 0 && (
          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-sm">
            <p className="text-slate-500">
              Page {pg.page} of {pg.totalPages} · {pg.total} transaction{pg.total === 1 ? '' : 's'}
            </p>
            <div className="flex gap-2">
              <button className="btn btn-secondary !py-1.5" onClick={() => setPage((p) => p - 1)} disabled={page <= 1 || loading}>Previous</button>
              <button className="btn btn-secondary !py-1.5" onClick={() => setPage((p) => p + 1)} disabled={page >= pg.totalPages || loading}>Next</button>
            </div>
          </div>
        )}
      </div>

      {selected && <DetailModal id={selected} onClose={closeModal} />}
    </div>
  );
}
