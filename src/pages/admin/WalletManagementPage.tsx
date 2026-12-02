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
import { formatCurrency, formatDate } from '../../lib/formatters';
import {
  executeAdminWalletAdjustment,
  fetchAllWalletsForAdmin,
  fetchUserTransactionsForAdmin,
} from '../../lib/walletApi';
import { useToast } from '../../components/admin/ToastProvider';
import { useAuth } from '../../context/AuthContext';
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

  // Adjustment Modal (supports both clicking a row OR quick-adding via Email/UID)
  const [adjustModalOpen, setAdjustModalOpen] = useState(false);
  const [adjustType, setAdjustType] = useState<'credit' | 'debit'>('credit');
  const [targetUserInput, setTargetUserInput] = useState('');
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
      const list = await fetchAllWalletsForAdmin();
      setWallets(list);
    } catch (err: any) {
      showToast('error', 'Failed to fetch wallets: ' + (err?.message || 'Unknown error'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWallets();
  }, []);

  const openAdjustment = (w: ExtendedWalletRow | null, type: 'credit' | 'debit') => {
    setSelectedWallet(w);
    setTargetUserInput(w ? w.userId : '');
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
      const txs = await fetchUserTransactionsForAdmin(w.userId);
      setUserTransactions(txs);
    } catch {
      setUserTransactions([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleExecuteAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetIdentifier = (selectedWallet?.userId || targetUserInput).trim();
    if (!targetIdentifier) {
      showToast('warning', 'Select a user or enter their Email / User UID.');
      return;
    }

    const amount = parseFloat(adjustAmount);
    if (isNaN(amount) || amount <= 0) {
      showToast('warning', 'Please enter a valid positive adjustment amount.');
      return;
    }

    setAdjusting(true);
    try {
      const result = await executeAdminWalletAdjustment({
        userId: targetIdentifier,
        adjustType,
        amount,
        reason: adjustReason.trim(),
        adminEmail: user?.email || 'admin',
      });

      showToast(
        'success',
        `${formatCurrency(amount, 'INR')} ${adjustType === 'credit' ? 'added to' : 'deducted from'} wallet! New balance: ${formatCurrency(result.newBalance, 'INR')}`
      );
      setAdjustModalOpen(false);
      fetchWallets();
    } catch (err: any) {
      showToast('error', 'Adjustment failed: ' + (err?.message || 'Unknown error'));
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Wallet Management (INR ₹)</h1>
          <p className="text-sm text-slate-400">
            Manually add or deduct user funds, supervise wallet ledgers, and inspect deposit histories
          </p>
        </div>

        <button
          type="button"
          onClick={() => openAdjustment(null, 'credit')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-xs sm:text-sm font-bold text-white shadow-lg shadow-emerald-600/20 transition-all cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Manual Add Funds</span>
        </button>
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
      {adjustModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Wallet className="w-5 h-5 text-emerald-400" />
                <span>Manual {adjustType === 'credit' ? 'Add Funds (Credit)' : 'Deduct Funds (Debit)'}</span>
              </h2>
              <button onClick={() => setAdjustModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedWallet ? (
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1">
                <div className="text-slate-400">Target User:</div>
                <div className="font-semibold text-white">{selectedWallet.userName} ({selectedWallet.userEmail})</div>
                <div className="text-slate-400 pt-1">Current Balance:</div>
                <div className="text-base font-bold text-emerald-400">
                  {formatCurrency(selectedWallet.availableBalance, 'INR')}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustType('credit')}
                    className={`py-2 rounded-xl font-bold border cursor-pointer ${
                      adjustType === 'credit'
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    + Add Funds (Credit)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustType('debit')}
                    className={`py-2 rounded-xl font-bold border cursor-pointer ${
                      adjustType === 'debit'
                        ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    - Deduct Funds
                  </button>
                </div>

                {wallets.length > 0 && (
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">
                      Select Registered User
                    </label>
                    <select
                      value={targetUserInput}
                      onChange={(e) => setTargetUserInput(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-emerald-500/50"
                    >
                      <option value="">-- Choose user or type Email / UID below --</option>
                      {wallets.map((w) => (
                        <option key={w.userId} value={w.userId}>
                          {w.userEmail !== w.userId ? `${w.userEmail} (${w.userName})` : w.userId} — Bal: ₹{w.availableBalance.toFixed(2)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    Or Enter User Email / Firebase UID *
                  </label>
                  <input
                    type="text"
                    required
                    value={targetUserInput}
                    onChange={(e) => setTargetUserInput(e.target.value)}
                    placeholder="user@gmail.com or Firebase UID"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:outline-none focus:border-emerald-500/50"
                  />
                </div>
              </div>
            )}

            <form onSubmit={handleExecuteAdjustment} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Amount (₹ INR) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(e.target.value)}
                  placeholder="e.g. 100.00"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-bold text-base focus:outline-none focus:border-emerald-500/50"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[50, 100, 250, 500, 1000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setAdjustAmount(String(amt))}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                    >
                      +₹{amt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Note / Reference (Optional)
                </label>
                <textarea
                  rows={2}
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="e.g. Cash / Direct UPI received manually"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setAdjustModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer"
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
                  {adjusting ? 'Processing...' : adjustType === 'credit' ? 'Add Funds Now' : 'Confirm Debit'}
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
