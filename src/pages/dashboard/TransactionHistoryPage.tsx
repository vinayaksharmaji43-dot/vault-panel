import React, { useEffect, useState } from 'react';
import { Receipt, AlertCircle, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { fetchUserWalletAndTransactions } from '../../lib/walletApi';
import { TableSkeleton } from '../../components/dashboard/LoadingSkeleton';
import type { TransactionDoc } from '../../types/dashboard';

export const TransactionHistoryPage: React.FC = () => {
  const { user } = useAuth();
  const [transactions, setTransactions] = useState<TransactionDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<'all' | 'Deposit' | 'Order' | 'Refund'>('all');

  const loadHistory = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const { transactions: list } = await fetchUserWalletAndTransactions(user.uid);
      setTransactions(list);
    } catch (err) {
      setError((err as Error)?.message || 'Failed to load transaction history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHistory();
    const onUpdated = () => void loadHistory();
    window.addEventListener('vault:wallet-updated', onUpdated);
    return () => window.removeEventListener('vault:wallet-updated', onUpdated);
  }, [user]);

  const filtered = transactions.filter((tx) =>
    filterType === 'all' ? true : tx.type === filterType
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Transaction History</h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Complete ledger of your UPI deposits, UTR verifications, order charges, and refunds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'Deposit', 'Order', 'Refund'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilterType(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                filterType === tab
                  ? 'bg-indigo-600/20 border-indigo-500 text-white'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {tab === 'all' ? 'All' : `${tab}s`}
            </button>
          ))}
          <button
            type="button"
            onClick={() => loadHistory()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 hover:text-cyan-400 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={5} />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-12 text-center">
          <Receipt className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <h3 className="text-base font-bold text-white mb-1">No transactions recorded</h3>
          <p className="text-xs sm:text-sm text-slate-400">
            All verified UPI deposits and order activity will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-slate-900/70 border border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-800 text-slate-400 text-xs uppercase bg-slate-950/40">
              <tr>
                <th className="px-5 py-3.5">Date &amp; Time</th>
                <th className="px-5 py-3.5">Transaction ID / UTR</th>
                <th className="px-5 py-3.5">Type</th>
                <th className="px-5 py-3.5">Details</th>
                <th className="px-5 py-3.5">Amount</th>
                <th className="px-5 py-3.5">Updated Balance</th>
                <th className="px-5 py-3.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.map((tx) => {
                const isCredit = tx.type === 'Deposit' || tx.type === 'Refund';
                return (
                  <tr key={tx.id} className="hover:bg-slate-900/80">
                    <td className="px-5 py-4 text-slate-300 text-xs whitespace-nowrap">
                      {formatDate(tx.paidAt || tx.createdAt)}
                    </td>
                    <td className="px-5 py-4">
                      <div className="font-mono text-xs text-cyan-300">{tx.transactionId}</div>
                      {tx.utr && (
                        <div className="font-mono text-[11px] text-emerald-300 mt-0.5">
                          UTR: {tx.utr}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-4 font-medium text-white">{tx.type}</td>
                    <td
                      className="px-5 py-4 text-xs text-slate-400 max-w-sm truncate"
                      title={tx.description || undefined}
                    >
                      {tx.description || '—'}
                    </td>
                    <td
                      className={`px-5 py-4 font-bold whitespace-nowrap ${
                        isCredit ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {isCredit ? '+' : '-'}
                      {formatCurrency(tx.amount, 'INR')}
                    </td>
                    <td className="px-5 py-4 font-mono text-xs text-slate-300 whitespace-nowrap">
                      {typeof tx.balanceAfter === 'number'
                        ? formatCurrency(tx.balanceAfter, 'INR')
                        : '—'}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          tx.status === 'Completed'
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : tx.status === 'Pending'
                            ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                            : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                        }`}
                      >
                        {tx.type === 'Order' && tx.status !== 'Completed'
                          ? 'Incomplete'
                          : tx.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
