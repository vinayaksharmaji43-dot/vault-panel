import React, { useEffect, useState } from 'react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { Receipt, AlertCircle } from 'lucide-react';
import { db } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { TableSkeleton } from '../../components/dashboard/LoadingSkeleton';
import type { TransactionDoc } from '../../types/dashboard';

export const TransactionHistoryPage: React.FC = () => {
  const { user } = useAuth();
  const [transactions, setTransactions] = useState<TransactionDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function fetchTransactions() {
      if (!user) return;
      setLoading(true);
      setError(null);
      try {
        const q = query(collection(db, 'transactions'), where('userId', '==', user.uid));
        const snap = await getDocs(q);
        if (active) {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<TransactionDoc, 'id'>),
          }));
          list.sort((a, b) => {
            const ta = a.createdAt ? new Date(formatDate(a.createdAt)).getTime() : 0;
            const tb = b.createdAt ? new Date(formatDate(b.createdAt)).getTime() : 0;
            return tb - ta;
          });
          setTransactions(list);
        }
      } catch (err) {
        if (active) {
          setError((err as Error)?.message || 'Failed to load transaction history.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchTransactions();
    return () => {
      active = false;
    };
  }, [user]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Transaction History</h2>
        <p className="text-xs sm:text-sm text-slate-400">
          Complete ledger of your deposits, order payments, and refunds.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={5} />
      ) : transactions.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-12 text-center">
          <Receipt className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <h3 className="text-base font-bold text-white mb-1">No transactions recorded</h3>
          <p className="text-xs sm:text-sm text-slate-400">
            All verified wallet activity will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-slate-900/70 border border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-800 text-slate-400 text-xs uppercase">
              <tr>
                <th className="px-5 py-3.5">Transaction ID</th>
                <th className="px-5 py-3.5">Transaction Type</th>
                <th className="px-5 py-3.5">Amount</th>
                <th className="px-5 py-3.5">Date</th>
                <th className="px-5 py-3.5">Transaction Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {transactions.map((tx) => (
                <tr key={tx.id} className="hover:bg-slate-900/80">
                  <td className="px-5 py-4 font-mono text-xs text-cyan-300">{tx.transactionId}</td>
                  <td className="px-5 py-4 font-medium text-white">{tx.type}</td>
                  <td className="px-5 py-4 font-semibold text-slate-200">
                    {formatCurrency(tx.amount)}
                  </td>
                  <td className="px-5 py-4 text-slate-400 text-xs">{formatDate(tx.createdAt)}</td>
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
                      {tx.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
