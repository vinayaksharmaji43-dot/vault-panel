import React, { useEffect, useState } from 'react';
import {
  Wallet,
  Search,
  PlusCircle,
  MinusCircle,
  History,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  collection,
  getDocs,
  doc,
  runTransaction,
  serverTimestamp,
  addDoc,
  query,
  where,
  orderBy,
  limit,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';
import { useAuth } from '../../context/AuthContext';
import type { WalletDoc, UserProfile } from '../../types/dashboard';
import type { AdminWalletTransaction } from '../../types/admin';

interface ExtendedWalletRow {
  userId: string;
  userName: string;
  userEmail: string;
  availableBalance: number;
  totalDeposits: number;
  totalSpending: number;
}

export const WalletManagementPage: React.FC = () => {
  const [wallets, setWallets] = useState<ExtendedWalletRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedWallet, setSelectedWallet] = useState<ExtendedWalletRow | null>(null);

  // Adjustment Modal
  const [adjustModalOpen, setAdjustModalOpen] = useState(false);
  const [adjustType, setAdjustType] = useState<'credit' | 'debit'>('credit');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  // User transaction history drawer
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [userTransactions, setUserTransactions] = useState<AdminWalletTransaction[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const { user } = useAuth();
  const { showToast } = useToast();

  const fetchWallets = async () => {
    setLoading(true);
    try {
      // 1. Fetch Users
      const usersSnap = await getDocs(collection(db, 'users'));
      const userMap = new Map<string, UserProfile>();
      usersSnap.forEach((d) => userMap.set(d.id, d.data() as UserProfile));

      // 2. Fetch Wallets
      const walletsSnap = await getDocs(collection(db, 'wallets'));
      const list: ExtendedWalletRow[] = [];

      walletsSnap.forEach((d) => {
        const w = d.data() as WalletDoc;
        const u = userMap.get(d.id);
        list.push({
          userId: d.id,
          userName: u?.displayName || 'Vault User',
          userEmail: u?.email || 'N/A',
          availableBalance: w.availableBalance || 0,
          totalDeposits: w.totalDeposits || 0,
          totalSpending: w.totalSpending || 0,
        });
      });

      // Also include users who don't have a wallet doc initialized yet
      userMap.forEach((u, uid) => {
        if (!list.some((item) => item.userId === uid)) {
          list.push({
            userId: uid,
            userName: u.displayName || 'Vault User',
            userEmail: u.email || 'N/A',
            availableBalance: 0,
            totalDeposits: 0,
            totalSpending: 0,
          });
        }
      });

      setWallets(list);
    } catch (err: any) {
      showToast('error', 'Failed to fetch wallets: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWallets();
  }, []);

  const openAdjustment = (w: ExtendedWalletRow, type: 'credit' | 'debit') => {
    setSelectedWallet(w);
    setAdjustType(type);
    setAdjustAmount('');
    setAdjustReason('');
    setAdjustModalOpen(true);
  };

  const openHistory = async (w: ExtendedWalletRow) => {
    setSelectedWallet(w);
    setHistoryDrawerOpen(true);
    setHistoryLoading(true);
    try {
      const q = query(
        collection(db, 'transactions'),
        where('userId', '==', w.userId),
        orderBy('createdAt', 'desc'),
        limit(20)
      );
      const snap = await getDocs(q);
      const txs: AdminWalletTransaction[] = [];
      snap.forEach((d) => txs.push({ id: d.id, ...d.data() } as AdminWalletTransaction));
      setUserTransactions(txs);
    } catch {
      setUserTransactions([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleExecuteAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWallet) return;

    const amount = parseFloat(adjustAmount);
    if (isNaN(amount) || amount <= 0) {
      showToast('warning', 'Please enter a valid positive adjustment amount.');
      return;
    }
    if (!adjustReason.trim()) {
      showToast('warning', 'A mandatory reason is required for financial auditing.');
      return;
    }

    setAdjusting(true);
    try {
      await runTransaction(db, async (txn) => {
        const walletRef = doc(db, 'wallets', selectedWallet.userId);
        const walletSnap = await txn.get(walletRef);
        const curBal = walletSnap.exists()
          ? walletSnap.data().availableBalance || 0
          : 0;

        let newBal = curBal;
        if (adjustType === 'credit') {
          newBal = Math.round((curBal + amount) * 100) / 100;
        } else {
          if (curBal < amount) {
            throw new Error(`Insufficient wallet balance. Current balance is ${formatCurrency(curBal, 'INR')}. Negative balances are prohibited.`);
          }
          newBal = Math.round((curBal - amount) * 100) / 100;
        }

        txn.set(
          walletRef,
          {
            userId: selectedWallet.userId,
            availableBalance: newBal,
            currency: 'INR',
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        // Record immutable ledger entry in transactions
        const txId = `TX-ADJ-${Date.now().toString().slice(-6)}`;
        const txRef = doc(db, 'transactions', txId);
        txn.set(txRef, {
          transactionId: txId,
          userId: selectedWallet.userId,
          type: adjustType === 'credit' ? 'Manual Credit' : 'Manual Debit',
          amount,
          status: 'Completed',
          description: `Admin adjustment (${adjustType}): ${adjustReason.trim()}`,
          adjustedBy: user?.email || 'admin',
          adjustmentReason: adjustReason.trim(),
          createdAt: serverTimestamp(),
        });
      });

      // Write to admin activity log
      await addDoc(collection(db, 'adminActivityLogs'), {
        adminUid: user?.uid || 'system',
        adminEmail: user?.email || 'admin@vaultpanel.app',
        action: adjustType === 'credit' ? 'WALLET_MANUAL_CREDIT' : 'WALLET_MANUAL_DEBIT',
        details: `Adjusted user ${selectedWallet.userEmail} by ${formatCurrency(amount, 'INR')}. Reason: ${adjustReason.trim()}`,
        targetCollection: 'wallets',
        targetDocId: selectedWallet.userId,
        createdAt: serverTimestamp(),
      });

      showToast('success', `Wallet successfully ${adjustType === 'credit' ? 'credited' : 'debited'} with ${formatCurrency(amount, 'INR')}.`);
      setAdjustModalOpen(false);
      fetchWallets();
    } catch (err: any) {
      showToast('error', 'Adjustment failed: ' + err.message);
    } finally {
      setAdjusting(false);
    }
  };

  const filtered = wallets.filter((w) => {
    const term = search.toLowerCase();
    return (
      w.userName.toLowerCase().includes(term) ||
      w.userEmail.toLowerCase().includes(term) ||
      w.userId.toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Wallet Management (INR ₹)</h1>
        <p className="text-sm text-slate-400">
          Supervise user wallet ledgers, deposit histories, and execute authorized manual balance adjustments
        </p>
      </div>

      {/* Security alert */}
      <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800 text-xs text-slate-400 flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-white">Immutable Ledger Guarantee:</span> Every manual balance adjustment requires a mandatory business justification, logs the authorized admin identity, executes through an atomic transaction, and creates a non-deletable ledger record in the transaction history.
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative w-full">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by user name, email, or UID..."
          className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
        />
      </div>

      {/* Wallets Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5">User</th>
                <th className="px-5 py-3.5">Available Balance</th>
                <th className="px-5 py-3.5">Total Deposits</th>
                <th className="px-5 py-3.5">Total Spent</th>
                <th className="px-5 py-3.5 text-right">Ledger Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-500">
                    Loading customer wallets...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-500">
                    No matching user wallets found.
                  </td>
                </tr>
              ) : (
                filtered.map((w) => (
                  <tr key={w.userId} className="hover:bg-slate-800/40 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-white">{w.userName}</div>
                      <div className="text-xs text-slate-400 font-mono">{w.userEmail}</div>
                    </td>
                    <td className="px-5 py-3.5 font-bold text-base text-emerald-400">
                      {formatCurrency(w.availableBalance, 'INR')}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-300 font-semibold">
                      {formatCurrency(w.totalDeposits, 'INR')}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-300 font-semibold">
                      {formatCurrency(w.totalSpending, 'INR')}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => openHistory(w)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 flex items-center gap-1 cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>Ledger</span>
                        </button>
                        <button
                          onClick={() => openAdjustment(w, 'credit')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          <span>Credit</span>
                        </button>
                        <button
                          onClick={() => openAdjustment(w, 'debit')}
                          className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <MinusCircle className="w-3.5 h-3.5" />
                          <span>Debit</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manual Adjustment Modal */}
      {adjustModalOpen && selectedWallet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Wallet className="w-5 h-5 text-amber-400" />
                <span>Manual Wallet {adjustType === 'credit' ? 'Credit' : 'Debit'}</span>
              </h2>
              <button onClick={() => setAdjustModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1">
              <div className="text-slate-400">Target User:</div>
              <div className="font-semibold text-white">{selectedWallet.userName} ({selectedWallet.userEmail})</div>
              <div className="text-slate-400 pt-1">Current Balance:</div>
              <div className="text-base font-bold text-emerald-400">
                {formatCurrency(selectedWallet.availableBalance, 'INR')}
              </div>
            </div>

            <form onSubmit={handleExecuteAdjustment} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Adjustment Amount (₹ INR) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(e.target.value)}
                  placeholder="e.g. 500.00"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-bold text-base focus:outline-none focus:border-amber-500/50"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Mandatory Audit Reason / Reference *
                </label>
                <textarea
                  required
                  rows={3}
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="e.g. Authorized manual bank transfer receipt #UPI-89421..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-amber-500/50"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setAdjustModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjusting}
                  className={`px-4 py-2 rounded-xl font-bold text-white transition-all cursor-pointer ${
                    adjustType === 'credit'
                      ? 'bg-emerald-600 hover:bg-emerald-500'
                      : 'bg-rose-600 hover:bg-rose-500'
                  }`}
                >
                  {adjusting ? 'Committing...' : `Confirm ${adjustType === 'credit' ? 'Credit' : 'Debit'}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transaction History Drawer */}
      {historyDrawerOpen && selectedWallet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <History className="w-5 h-5 text-amber-400" />
                <span>Ledger History — {selectedWallet.userName}</span>
              </h2>
              <button onClick={() => setHistoryDrawerOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950 text-slate-400">
                    <th className="p-2.5">TX ID</th>
                    <th className="p-2.5">Type</th>
                    <th className="p-2.5">Amount</th>
                    <th className="p-2.5">Description</th>
                    <th className="p-2.5">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/40">
                  {historyLoading ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-500">Loading ledger records...</td>
                    </tr>
                  ) : userTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-500">No transactions found for this user.</td>
                    </tr>
                  ) : (
                    userTransactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-slate-800/20">
                        <td className="p-2.5 font-mono text-slate-400">{tx.transactionId || tx.id}</td>
                        <td className="p-2.5 font-bold text-white">{tx.type}</td>
                        <td className="p-2.5 font-mono font-bold text-amber-400">{formatCurrency(tx.amount, 'INR')}</td>
                        <td className="p-2.5 text-slate-300 max-w-[200px] truncate">{tx.description || '—'}</td>
                        <td className="p-2.5 text-slate-400">{formatDate(tx.createdAt)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
