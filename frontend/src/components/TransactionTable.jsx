import { formatDateTime, formatMoney } from '../utils/format';

const TYPE_LABEL = { DEPOSIT: 'Deposit', WITHDRAWAL: 'Withdrawal', TRANSFER: 'Transfer' };

const STATUS_STYLE = {
  COMPLETED: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  FAILED: 'bg-red-50 text-red-700 ring-red-600/20',
  PENDING: 'bg-amber-50 text-amber-700 ring-amber-600/20',
};

export function StatusBadge({ status }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLE[status] || STATUS_STYLE.PENDING}`}>
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </span>
  );
}

export function describe(tx) {
  if (tx.type === 'DEPOSIT') return 'Deposit';
  if (tx.type === 'WITHDRAWAL') return 'Withdrawal';
  if (tx.direction === 'CREDIT') return `Received from ${tx.counterpartyAccountNumber ?? 'account'}`;
  if (tx.direction === 'DEBIT') return `Sent to ${tx.counterpartyAccountNumber ?? 'account'}`;
  return TYPE_LABEL[tx.type] || tx.type;
}

export function signedAmount(tx) {
  const credit = tx.direction === 'CREDIT';
  return { credit, text: `${credit ? '+' : '−'}${formatMoney(tx.amount)}` };
}

export default function TransactionTable({ items, onSelect, emptyText = 'No transactions yet.' }) {
  if (!items.length) {
    return <p className="py-10 text-center text-sm text-slate-500">{emptyText}</p>;
  }
  return (
    <>
      {/* Table on larger screens */}
      <div className="hidden overflow-x-auto sm:block">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead>
            <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3">Date</th>
              <th className="px-3 py-3">Details</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((tx) => {
              const amt = signedAmount(tx);
              return (
                <tr key={tx.id} onClick={onSelect ? () => onSelect(tx) : undefined} className={onSelect ? 'cursor-pointer hover:bg-slate-50' : ''}>
                  <td className="whitespace-nowrap px-3 py-3 text-slate-500">{formatDateTime(tx.createdAt)}</td>
                  <td className="px-3 py-3">
                    <p className="font-medium text-slate-800">{describe(tx)}</p>
                    {tx.description && <p className="max-w-xs truncate text-xs text-slate-500">{tx.description}</p>}
                  </td>
                  <td className="px-3 py-3"><StatusBadge status={tx.status} /></td>
                  <td className={`whitespace-nowrap px-3 py-3 text-right font-semibold ${amt.credit ? 'text-emerald-600' : 'text-slate-800'}`}>{amt.text}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Stacked list on phones */}
      <ul className="divide-y divide-slate-100 sm:hidden">
        {items.map((tx) => {
          const amt = signedAmount(tx);
          return (
            <li key={tx.id} className="flex items-center justify-between gap-3 py-3" onClick={onSelect ? () => onSelect(tx) : undefined}>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-800">{describe(tx)}</p>
                <p className="text-xs text-slate-500">{formatDateTime(tx.createdAt)}</p>
              </div>
              <div className="text-right">
                <p className={`text-sm font-semibold ${amt.credit ? 'text-emerald-600' : 'text-slate-800'}`}>{amt.text}</p>
                <StatusBadge status={tx.status} />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
