import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  CheckCircle,
  Clock,
  Search,
  Filter,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {
  collection,
  getDocs,
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';
import type { PaymentDoc, SiteSettings } from '../../types/admin';

export const PaymentManagementPage: React.FC = () => {
  const [payments, setPayments] = useState<PaymentDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Success' | 'Pending' | 'Failed'>('all');

  // Gateway Settings
  const [addFundsEnabled, setAddFundsEnabled] = useState(true);
  const [minDeposit, setMinDeposit] = useState('50');
  const [maxDeposit, setMaxDeposit] = useState('50000');
  const [savingSettings, setSavingSettings] = useState(false);

  const { showToast } = useToast();

  const fetchPaymentsAndSettings = async () => {
    setLoading(true);
    try {
      // 1. Fetch payments
      const snap = await getDocs(collection(db, 'payments'));
      const list: PaymentDoc[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() } as PaymentDoc));
      list.sort((a, b) => {
        const tA = (a.createdAt as any)?.seconds || 0;
        const tB = (b.createdAt as any)?.seconds || 0;
        return tB - tA;
      });
      setPayments(list);

      // 2. Fetch general settings
      const settingsSnap = await getDoc(doc(db, 'settings', 'general'));
      if (settingsSnap.exists()) {
        const s = settingsSnap.data() as SiteSettings;
        setAddFundsEnabled(s.addFundsEnabled ?? true);
        setMinDeposit(String(s.minDepositAmount ?? 50));
        setMaxDeposit(String(s.maxDepositAmount ?? 50000));
      }
    } catch (err: any) {
      showToast('error', 'Error loading payment data: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPaymentsAndSettings();
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const min = parseFloat(minDeposit);
    const max = parseFloat(maxDeposit);
    if (isNaN(min) || isNaN(max) || min < 1 || max < min) {
      showToast('warning', 'Please provide valid minimum and maximum deposit amounts.');
      return;
    }

    setSavingSettings(true);
    try {
      await setDoc(
        doc(db, 'settings', 'general'),
        {
          addFundsEnabled,
          minDepositAmount: min,
          maxDepositAmount: max,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      showToast('success', 'Payment gateway & deposit settings updated.');
    } catch (err: any) {
      showToast('error', 'Failed to save settings: ' + err.message);
    } finally {
      setSavingSettings(false);
    }
  };

  const filtered = payments.filter((p) => {
    const term = search.toLowerCase();
    const matchesSearch =
      (p.gatewayOrderId || p.id).toLowerCase().includes(term) ||
      (p.gatewayPaymentId || '').toLowerCase().includes(term) ||
      (p.userEmail || '').toLowerCase().includes(term) ||
      p.userId.toLowerCase().includes(term);
    const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Payment Gateway & Add Funds</h1>
        <p className="text-sm text-slate-400">
          Configure automated customer deposit limits, supervise gateway transactions, and inspect webhook statuses
        </p>
      </div>

      {/* Gateway Controls Card */}
      <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-amber-400" />
          <span>Add Funds Configuration (INR ₹)</span>
        </h2>

        <form onSubmit={handleSaveSettings} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end text-xs">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Minimum Deposit Amount (₹)</label>
            <input
              type="number"
              required
              value={minDeposit}
              onChange={(e) => setMinDeposit(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-bold focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Maximum Deposit Amount (₹)</label>
            <input
              type="number"
              required
              value={maxDeposit}
              onChange={(e) => setMaxDeposit(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-bold focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 cursor-pointer py-2">
              <input
                type="checkbox"
                checked={addFundsEnabled}
                onChange={(e) => setAddFundsEnabled(e.target.checked)}
                className="rounded bg-slate-950 border-slate-800 text-amber-500"
              />
              <span className="text-slate-300 font-medium">Add Funds Enabled</span>
            </label>

            <button
              type="submit"
              disabled={savingSettings}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-white font-semibold hover:brightness-110 transition-all cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingSettings ? 'Saving...' : 'Save Limits'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Security notice */}
      <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800 text-xs text-slate-400 flex items-start gap-3">
        <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-white">Idempotent Webhook Verification:</span> Incoming payment gateway webhooks must be cryptographically verified using the gateway secret signature on the Cloudflare Worker backend. Wallets are never credited client-side, and repeated webhook deliveries are de-duplicated by transaction ID to prevent duplicate balance additions.
        </div>
      </div>

      {/* Search and filters */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search payments by Order ID, Reference, or User email..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={statusFilter}
            onChange={(e: any) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-300 focus:outline-none"
          >
            <option value="all">All Payment Statuses</option>
            <option value="Success">Success Only</option>
            <option value="Pending">Pending Only</option>
            <option value="Failed">Failed Only</option>
          </select>
        </div>
      </div>

      {/* Payments Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5">Gateway Order ID</th>
                <th className="px-5 py-3.5">User</th>
                <th className="px-5 py-3.5">Amount</th>
                <th className="px-5 py-3.5">Gateway Reference</th>
                <th className="px-5 py-3.5">Webhook Verified</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    Loading payments...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    No gateway payment records found.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="px-5 py-3.5 font-mono text-xs font-bold text-white">
                      {p.gatewayOrderId || p.id}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-400">
                      {p.userEmail || p.userId.slice(0, 10)}
                    </td>
                    <td className="px-5 py-3.5 font-bold text-emerald-400">
                      {formatCurrency(p.amount, 'INR')}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-300">
                      {p.gatewayPaymentId || '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      {p.webhookProcessed ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400 text-xs font-semibold">
                          <CheckCircle className="w-3.5 h-3.5" /> Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-400 text-xs">
                          <Clock className="w-3.5 h-3.5" /> Pending
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          p.status === 'Success'
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : p.status === 'Pending'
                            ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                            : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-400">{formatDate(p.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
