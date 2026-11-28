import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import {
  Wallet,
  ArrowDownCircle,
  ArrowUpCircle,
  Plus,
  Receipt,
  AlertCircle,
  Info,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { CardsSkeleton, TableSkeleton } from '../../components/dashboard/LoadingSkeleton';
import type { WalletDoc, TransactionDoc } from '../../types/dashboard';

export const WalletPage: React.FC = () => {
  const { user } = useAuth();
  const [wallet, setWallet] = useState<WalletDoc | null>(null);
  const [transactions, setTransactions] = useState<TransactionDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAddFundsInfo, setShowAddFundsInfo] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadWallet() {
      if (!user) return;
      setLoading(true);
      setError(null);
      try {
        const [walletSnap, txSnap] = await Promise.all([
          getDoc(doc(db, 'wallets', user.uid)),
          getDocs(query(collection(db, 'transactions'), where('userId', '==', user.uid))),
        ]);

        if (!active) return;

        if (walletSnap.exists()) {
          setWallet(walletSnap.data() as WalletDoc);
        } else {
          setWallet({
            userId: user.uid,
            availableBalance: 0,
            totalDeposits: 0,
            totalSpending: 0,
            currency: 'USD',
          });
        }

        const list = txSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TransactionDoc, 'id'>),
        }));
        list.sort((a, b) => {
          const ta = a.createdAt ? new Date(formatDate(a.createdAt)).getTime() : 0;
          const tb = b.createdAt ? new Date(formatDate(b.createdAt)).getTime() : 0;
          return tb - ta;
        });
        setTransactions(list);
      } catch (err) {
        if (active) {
          setError((err as Error)?.message || 'Failed to load wallet data.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadWallet();
    return () => {
      active = false;
    };
  }, [user]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Wallet</h2>
          <p className="text-xs sm:text-sm text-slate-400">
            View your available balance, deposits, spending, and verified wallet transactions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddFundsInfo((prev) => !prev)}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-500 hover:from-indigo-500 hover:to-cyan-400 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Funds</span>
        </button>
      </div>

      {showAddFundsInfo && (
        <div className="rounded-2xl bg-indigo-500/10 border border-indigo-500/30 p-5 flex items-start gap-3 text-xs sm:text-sm text-indigo-200">
          <Info className="w-5 h-5 text-cyan-400 flex-shrink-0 mt-0.5" />
          <div className="space-y-2">
            <p className="font-semibold text-white">Server-Verified Deposits</p>
            <p className="text-slate-300">
              All wallet deposits are verified strictly on the backend to protect your account balance. Automated payment gateway integration is disabled in this phase. To request a manual deposit verification, please open a support ticket.
            </p>
            <Link
              to="/dashboard/support"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-400 hover:underline"
            >
              Open Support Ticket &rarr;
            </Link>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <CardsSkeleton count={3} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">Available Balance</span>
              <Wallet className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="text-3xl font-extrabold text-white">
              {formatCurrency(wallet?.availableBalance || 0, wallet?.currency || 'USD')}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">Total Deposits</span>
              <ArrowDownCircle className="w-5 h-5 text-cyan-400" />
            </div>
            <div className="text-3xl font-extrabold text-white">
              {formatCurrency(wallet?.totalDeposits || 0, wallet?.currency || 'USD')}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">Total Spending</span>
              <ArrowUpCircle className="w-5 h-5 text-indigo-400" />
            </div>
            <div className="text-3xl font-extrabold text-white">
              {formatCurrency(wallet?.totalSpending || 0, wallet?.currency || 'USD')}
            </div>
          </div>
        </div>
      )}

      <div>
        <h3 className="text-base font-bold text-white mb-4">Wallet Transaction History</h3>
        {loading ? (
          <TableSkeleton rows={4} />
        ) : transactions.length === 0 ? (
          <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-10 text-center">
            <Receipt className="w-10 h-10 text-slate-600 mx-auto mb-3" />
            <h4 className="text-sm font-bold text-white mb-1">No wallet transactions yet</h4>
            <p className="text-xs text-slate-400">
              Your deposits, order charges, and refunds will appear here.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-800 text-slate-400 text-xs uppercase">
                <tr>
                  <th className="px-5 py-3.5">Transaction ID</th>
                  <th className="px-5 py-3.5">Type</th>
                  <th className="px-5 py-3.5">Amount</th>
                  <th className="px-5 py-3.5">Date</th>
                  <th className="px-5 py-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {transactions.slice(0, 10).map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-900/80">
                    <td className="px-5 py-3.5 font-mono text-xs text-cyan-300">
                      {tx.transactionId}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-white">{tx.type}</td>
                    <td className="px-5 py-3.5 font-semibold text-slate-200">
                      {formatCurrency(tx.amount)}
                    </td>
                    <td className="px-5 py-3.5 text-slate-400 text-xs">
                      {formatDate(tx.createdAt)}
                    </td>
                    <td className="px-5 py-3.5">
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
    </div>
  );
};
