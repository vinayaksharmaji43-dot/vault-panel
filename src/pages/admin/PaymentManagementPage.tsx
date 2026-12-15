import React, { useCallback, useEffect, useState } from 'react';
import {
  CreditCard,
  CheckCircle,
  Clock,
  Search,
  Filter,
  Save,
  ShieldCheck,
  RefreshCw,
  Mail,
  Activity,
  XCircle,
  KeyRound,
  AlertTriangle,
  Coins,
} from 'lucide-react';
import { formatCurrency, formatDate } from '../../lib/formatters';
import {
  adminActionBinanceDepositClient,
  fetchAllPaymentRecords,
  fetchBinanceHealth,
  fetchBinanceSettings,
  fetchDepositSettings,
  fetchFamPayHealth,
  fetchPaymentMethods,
  saveBinanceSettingsAdmin,
  saveDepositSettings,
  savePaymentMethods,
  type BinanceGatewaySettings,
  type BinanceHealthStatus,
  type FamPayHealthStatus,
  type PaymentMethodConfigItem,
} from '../../lib/walletApi';
import { useToast } from '../../components/admin/ToastProvider';
import type { PaymentDoc } from '../../types/admin';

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

  // Configured Payment Methods
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodConfigItem[]>([]);
  const [newMethodName, setNewMethodName] = useState('');
  const [newMethodType, setNewMethodType] = useState<PaymentMethodConfigItem['type']>('upi_qr');
  const [newMethodDetails, setNewMethodDetails] = useState('');
  const [savingMethods, setSavingMethods] = useState(false);

  // Live FamPay Gateway Health
  const [gatewayHealth, setGatewayHealth] = useState<FamPayHealthStatus | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  // Binance Auto-Verify Settings & Health
  const [binanceSettings, setBinanceSettings] = useState<BinanceGatewaySettings>({
    enabled: false,
    payId: '',
    usdtTrc20Address: '',
    usdtBep20Address: '',
    usdtInrRate: 88,
    minUsdtAmount: 1,
    instructions: '',
  });
  const [binanceHealth, setBinanceHealth] = useState<BinanceHealthStatus | null>(null);
  const [savingBinance, setSavingBinance] = useState(false);
  const [checkingBinanceHealth, setCheckingBinanceHealth] = useState(false);
  const [actingPaymentId, setActingPaymentId] = useState<string | null>(null);

  const { showToast } = useToast();

  const refreshHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const status = await fetchFamPayHealth();
      setGatewayHealth(status);
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  const fetchPaymentsAndSettings = useCallback(async () => {
    setLoading(true);
    try {
      const [list, settings, health, methods, bnSettings, bnHealth] = await Promise.all([
        fetchAllPaymentRecords(),
        fetchDepositSettings(),
        fetchFamPayHealth(),
        fetchPaymentMethods(true).catch(() => []),
        fetchBinanceSettings().catch(() => null),
        fetchBinanceHealth().catch(() => null),
      ]);

      setPayments(list);
      setAddFundsEnabled(settings.addFundsEnabled);
      setMinDeposit(String(settings.minDepositAmount));
      setMaxDeposit(String(settings.maxDepositAmount));
      setGatewayHealth(health);
      setPaymentMethods(methods);
      if (bnSettings) setBinanceSettings(bnSettings);
      if (bnHealth) setBinanceHealth(bnHealth);
    } catch (err: any) {
      showToast('error', 'Error loading payment data: ' + (err?.message || 'Unknown error'));
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchPaymentsAndSettings();
  }, [fetchPaymentsAndSettings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const min = parseFloat(minDeposit);
    const max = parseFloat(maxDeposit);
    if (isNaN(min) || isNaN(max) || min < 1 || max < min || max > 100000) {
      showToast('warning', 'Please enter valid deposit limits between ₹1 and ₹1,00,000.');
      return;
    }

    setSavingSettings(true);
    try {
      await saveDepositSettings({
        addFundsEnabled,
        minDepositAmount: min,
        maxDepositAmount: max,
        gatewayName: 'FamPay Instant UPI (Nobelots v3)',
      });
      showToast('success', 'Payment gateway & deposit settings saved.');
    } catch (err: any) {
      showToast('error', 'Failed to save settings: ' + (err?.message || 'Unknown error'));
    } finally {
      setSavingSettings(false);
    }
  };

  const successPayments = payments.filter((p) => p.status === 'Success');
  const pendingPayments = payments.filter((p) => p.status === 'Pending');
  const totalVerifiedVolume = successPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const uniqueDepositors = new Set(successPayments.map((p) => p.userId).filter(Boolean)).size;

  const filtered = payments.filter((p) => {
    const term = search.toLowerCase();
    const matchesSearch =
      (p.gatewayOrderId || p.id).toLowerCase().includes(term) ||
      (p.gatewayPaymentId || '').toLowerCase().includes(term) ||
      (p.userEmail || '').toLowerCase().includes(term) ||
      (p.userId || '').toLowerCase().includes(term);
    const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Payment Gateway &amp; Add Funds
          </h1>
          <p className="text-sm text-slate-400">
            Automated FamPay UPI verification (Nobelots Gateway v3.0.0), deposit limits, and live
            ledger
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchPaymentsAndSettings()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-cyan-400' : ''}`} />
          <span>Refresh Data</span>
        </button>
      </div>

      {/* Live Payment KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Verified UPI Volume
          </div>
          <div className="text-2xl font-extrabold text-emerald-400 mt-1">
            {formatCurrency(totalVerifiedVolume, 'INR')}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Auto-credited via FamPay</div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Successful Deposits
          </div>
          <div className="text-2xl font-extrabold text-white mt-1">{successPayments.length}</div>
          <div className="text-[11px] text-emerald-400 mt-1">100% UTR verified</div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Pending Checkouts
          </div>
          <div className="text-2xl font-extrabold text-amber-400 mt-1">{pendingPayments.length}</div>
          <div className="text-[11px] text-slate-500 mt-1">Awaiting customer UTR</div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Paying Users
          </div>
          <div className="text-2xl font-extrabold text-cyan-400 mt-1">{uniqueDepositors}</div>
          <div className="text-[11px] text-slate-500 mt-1">Total records: {payments.length}</div>
        </div>
      </div>

      {/* Live FamPay Automation Status Card */}
      <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Activity className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">
              FamPay Instant UPI Automation Status
            </h2>
          </div>

          <button
            type="button"
            onClick={() => refreshHealth()}
            disabled={checkingHealth}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-cyan-300 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${checkingHealth ? 'animate-spin' : ''}`} />
            <span>Test Gateway Health</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
            <div className="text-slate-400 font-medium">Gateway Endpoint</div>
            <div className="font-mono text-white font-semibold truncate">
              {gatewayHealth?.baseUrl || 'https://famapp.nobelots.cv'}
            </div>
            <div className="flex items-center gap-1.5 pt-1">
              {gatewayHealth?.backendAvailable ? (
                gatewayHealth.gatewayReachable ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                    <CheckCircle className="w-3.5 h-3.5" /> API Online
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-rose-400 font-semibold">
                    <XCircle className="w-3.5 h-3.5" /> Upstream Unreachable
                  </span>
                )
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" /> Backend Route Inactive
                </span>
              )}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
            <div className="text-slate-400 font-medium flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
              <span>Server API Secret</span>
            </div>
            <div className="font-mono text-white font-semibold">
              {gatewayHealth?.configured ? 'fp_•••••••••••• (Server Secret)' : 'Not Detected'}
            </div>
            <div className="text-[11px] text-slate-500 pt-1">
              Stored strictly in server env (`FAMPAY_API_KEY`)
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
            <div className="text-slate-400 font-medium flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-cyan-400" />
              <span>Gmail Auto-Verification</span>
            </div>
            <div className="font-mono text-white font-semibold truncate">
              {gatewayHealth?.gmailEmail || (gatewayHealth?.gmailConnected ? 'Connected' : '—')}
            </div>
            <div className="pt-1">
              {gatewayHealth?.gmailConnected ? (
                <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                  <CheckCircle className="w-3.5 h-3.5" /> Active ({gatewayHealth.gmailMethod || 'imap'})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
                  <Clock className="w-3.5 h-3.5" /> Waiting for /api/payments backend
                </span>
              )}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
            <div className="text-slate-400 font-medium">Automation Mode</div>
            <div className="text-white font-semibold">UPI QR + UTR + Invoice</div>
            <div className="text-[11px] text-emerald-400 pt-1">
              0% Fee • Idempotent UTR Credit
            </div>
          </div>
        </div>

        {gatewayHealth && !gatewayHealth.backendAvailable && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
            <div>
              <strong>Static Hosting Detected:</strong> Deploy the Node server (`npm start` /{' '}
              <code>server.mjs</code>) or Cloudflare Worker (<code>npm run deploy</code>) with{' '}
              <code>FAMPAY_API_URL</code> and <code>FAMPAY_API_KEY</code> set so{' '}
              <code>/api/payments/*</code> can process automated UPI orders securely without
              exposing keys in browser code.
            </div>
          </div>
        )}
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
              min="1"
              max="100000"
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
              min="1"
              max="100000"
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
          <span className="font-semibold text-white">Server-Verified Idempotent Crediting:</span>{' '}
          Every FamPay UPI QR / Invoice payment is verified server-side against your connected
          Gmail IMAP feed via <code>/api/payments/verify</code>. Wallets are never credited
          client-side, and duplicate UTR submissions are blocked to prevent double crediting.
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
            placeholder="Search payments by Order ID, UTR Reference, or User email..."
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
                <th className="px-5 py-3.5">UTR / Gateway Ref</th>
                <th className="px-5 py-3.5">Auto Verified</th>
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
                    No gateway payment records found yet. Deposits created via Add Funds appear here
                    automatically.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="font-mono text-xs font-bold text-white">
                        {p.gatewayOrderId || p.id}
                      </div>
                      <div className="text-[11px] text-cyan-400 mt-0.5">
                        {(p as any).gatewayType === 'invoice'
                          ? 'Payment Link'
                          : (p as any).gatewayType === 'binance_pay'
                          ? 'Binance Pay'
                          : (p as any).gatewayType === 'binance_usdt'
                          ? 'Binance USDT'
                          : 'UPI QR'}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="text-xs font-medium text-white">
                        {p.userEmail || 'Vault User'}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {(p.userId || '').slice(0, 14)}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-extrabold text-emerald-400">
                      +{formatCurrency(p.amount, 'INR')}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-cyan-300">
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
                      <div className="flex items-center gap-2">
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
                        {p.status === 'Pending' &&
                          ((p as any).gatewayType === 'binance_pay' ||
                            (p as any).gatewayType === 'binance_usdt') && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={actingPaymentId === p.id}
                                onClick={async () => {
                                  setActingPaymentId(p.id);
                                  try {
                                    const res = await adminActionBinanceDepositClient({
                                      id: p.id,
                                      action: 'approve',
                                    });
                                    showToast('success', res.message);
                                    await fetchPaymentsAndSettings();
                                  } catch (err: any) {
                                    showToast('error', err?.message || 'Approval failed');
                                  } finally {
                                    setActingPaymentId(null);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-[11px] font-bold text-white cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={actingPaymentId === p.id}
                                onClick={async () => {
                                  setActingPaymentId(p.id);
                                  try {
                                    const res = await adminActionBinanceDepositClient({
                                      id: p.id,
                                      action: 'reject',
                                    });
                                    showToast('info', res.message);
                                    await fetchPaymentsAndSettings();
                                  } catch (err: any) {
                                    showToast('error', err?.message || 'Reject failed');
                                  } finally {
                                    setActingPaymentId(null);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-rose-600/80 hover:bg-rose-500 disabled:opacity-50 text-[11px] font-bold text-white cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-300">
                      <div>{formatDate((p as any).verifiedAt || (p as any).paidAt || p.createdAt)}</div>
                      {(p as any).paidAt && (
                        <div className="text-[11px] text-slate-500">
                          Paid: {formatDate((p as any).paidAt)}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Binance Auto-Verify Gateway Settings */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSavingBinance(true);
          try {
            const saved = await saveBinanceSettingsAdmin({
              enabled: binanceSettings.enabled,
              payId: binanceSettings.payId,
              usdtTrc20Address: binanceSettings.usdtTrc20Address,
              usdtBep20Address: binanceSettings.usdtBep20Address,
              usdtInrRate: Number(binanceSettings.usdtInrRate) || 88,
              minUsdtAmount: Number(binanceSettings.minUsdtAmount) || 1,
              instructions: binanceSettings.instructions,
            });
            setBinanceSettings(saved);
            showToast('success', 'Binance payment settings saved.');
          } catch (err: any) {
            showToast('error', err?.message || 'Failed to save Binance settings');
          } finally {
            setSavingBinance(false);
          }
        }}
        className="rounded-2xl bg-slate-900/60 border border-slate-800 p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Coins className="w-4 h-4 text-amber-400" />
            <div>
              <h2 className="text-base font-bold text-white">
                Binance Pay &amp; USDT Auto-Verify Settings
              </h2>
              <p className="text-xs text-slate-400">
                Uses your server-side Read-Only Binance API keys to auto-verify Pay Order IDs &amp; USDT TxIDs
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={async () => {
                setCheckingBinanceHealth(true);
                try {
                  const h = await fetchBinanceHealth();
                  setBinanceHealth(h);
                  showToast(h.reachable ? 'success' : 'warning', h.message);
                } finally {
                  setCheckingBinanceHealth(false);
                }
              }}
              disabled={checkingBinanceHealth}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-300 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${checkingBinanceHealth ? 'animate-spin' : ''}`} />
              <span>Test Binance API</span>
            </button>

            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-semibold text-white cursor-pointer">
              <input
                type="checkbox"
                checked={binanceSettings.enabled}
                onChange={(e) =>
                  setBinanceSettings((prev) => ({ ...prev, enabled: e.target.checked }))
                }
                className="rounded border-slate-600 text-amber-500 focus:ring-amber-500"
              />
              <span>{binanceSettings.enabled ? 'Enabled' : 'Disabled'}</span>
            </label>
          </div>
        </div>

        {binanceHealth && (
          <div className="px-3.5 py-2.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-400">API Status:</span>
            <span
              className={`font-semibold ${
                binanceHealth.reachable
                  ? 'text-emerald-400'
                  : binanceHealth.configured
                  ? 'text-rose-400'
                  : 'text-amber-400'
              }`}
            >
              {binanceHealth.message}
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
          <div>
            <label className="block text-slate-400 font-semibold mb-1">
              Binance Pay ID / UID
            </label>
            <input
              type="text"
              value={binanceSettings.payId}
              onChange={(e) =>
                setBinanceSettings((prev) => ({ ...prev, payId: e.target.value }))
              }
              placeholder="e.g. 521849302"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-amber-400"
            />
          </div>
          <div>
            <label className="block text-slate-400 font-semibold mb-1">
              USDT TRC20 Address
            </label>
            <input
              type="text"
              value={binanceSettings.usdtTrc20Address}
              onChange={(e) =>
                setBinanceSettings((prev) => ({ ...prev, usdtTrc20Address: e.target.value }))
              }
              placeholder="T..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-amber-400"
            />
          </div>
          <div>
            <label className="block text-slate-400 font-semibold mb-1">
              USDT BEP20 (BSC) Address
            </label>
            <input
              type="text"
              value={binanceSettings.usdtBep20Address}
              onChange={(e) =>
                setBinanceSettings((prev) => ({ ...prev, usdtBep20Address: e.target.value }))
              }
              placeholder="0x..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-amber-400"
            />
          </div>
          <div>
            <label className="block text-slate-400 font-semibold mb-1">
              1 USDT = INR (₹) Rate
            </label>
            <input
              type="number"
              min={1}
              max={1000}
              step="0.5"
              value={binanceSettings.usdtInrRate}
              onChange={(e) =>
                setBinanceSettings((prev) => ({
                  ...prev,
                  usdtInrRate: Number(e.target.value),
                }))
              }
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-bold focus:outline-none focus:border-amber-400"
            />
          </div>
          <div>
            <label className="block text-slate-400 font-semibold mb-1">
              Minimum Deposit (USDT)
            </label>
            <input
              type="number"
              min={0.1}
              max={10000}
              step="0.1"
              value={binanceSettings.minUsdtAmount}
              onChange={(e) =>
                setBinanceSettings((prev) => ({
                  ...prev,
                  minUsdtAmount: Number(e.target.value),
                }))
              }
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-bold focus:outline-none focus:border-amber-400"
            />
          </div>
          <div>
            <label className="block text-slate-400 font-semibold mb-1">
              User Instructions
            </label>
            <input
              type="text"
              value={binanceSettings.instructions || ''}
              onChange={(e) =>
                setBinanceSettings((prev) => ({ ...prev, instructions: e.target.value }))
              }
              placeholder="Instructions shown on Wallet page"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingBinance}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-xs font-bold text-slate-950 transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingBinance ? 'Saving...' : 'Save Binance Settings'}</span>
          </button>
        </div>
      </form>

      {/* Configured Payment Methods CRUD */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">Configured Payment Methods</h2>
            <p className="text-xs text-slate-400">
              Enable, disable, add, or remove deposit methods shown to users
            </p>
          </div>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newMethodName.trim()) return;
            setSavingMethods(true);
            try {
              const next: PaymentMethodConfigItem[] = [
                ...paymentMethods,
                {
                  id: `pm_${Date.now()}`,
                  name: newMethodName.trim(),
                  type: newMethodType,
                  details: newMethodDetails.trim(),
                  minAmount: Number(minDeposit) || 10,
                  maxAmount: Number(maxDeposit) || 50000,
                  enabled: true,
                },
              ];
              const saved = await savePaymentMethods(next);
              setPaymentMethods(saved);
              setNewMethodName('');
              setNewMethodDetails('');
              showToast('success', 'Payment method added and saved.');
            } catch (err: any) {
              showToast('error', err?.message || 'Failed to add payment method');
            } finally {
              setSavingMethods(false);
            }
          }}
          className="grid grid-cols-1 sm:grid-cols-4 gap-2.5"
        >
          <input
            type="text"
            value={newMethodName}
            onChange={(e) => setNewMethodName(e.target.value)}
            placeholder="Method Name (e.g. Manual UPI)"
            required
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none"
          />
          <select
            value={newMethodType}
            onChange={(e) => setNewMethodType(e.target.value as PaymentMethodConfigItem['type'])}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none"
          >
            <option value="upi_qr">UPI QR</option>
            <option value="upi_invoice">UPI Link / Invoice</option>
            <option value="manual_upi">Manual UPI</option>
            <option value="bank_transfer">Bank Transfer</option>
            <option value="other">Other</option>
          </select>
          <input
            type="text"
            value={newMethodDetails}
            onChange={(e) => setNewMethodDetails(e.target.value)}
            placeholder="Instructions / UPI ID (optional)"
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={savingMethods}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition-all cursor-pointer disabled:opacity-50"
          >
            {savingMethods ? 'Saving...' : '+ Add Method'}
          </button>
        </form>

        <div className="divide-y divide-slate-800/70">
          {paymentMethods.length === 0 ? (
            <div className="py-4 text-xs text-slate-500">No payment methods configured.</div>
          ) : (
            paymentMethods.map((m) => (
              <div key={m.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-white">{m.name}</div>
                  <div className="text-slate-400">
                    Type: {m.type} {m.details ? `• ${m.details}` : ''} • ₹{m.minAmount}–₹{m.maxAmount}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={savingMethods}
                    onClick={async () => {
                      setSavingMethods(true);
                      try {
                        const next = paymentMethods.map((x) =>
                          x.id === m.id ? { ...x, enabled: !x.enabled } : x
                        );
                        const saved = await savePaymentMethods(next);
                        setPaymentMethods(saved);
                        showToast('success', `${m.name} ${!m.enabled ? 'enabled' : 'disabled'}.`);
                      } catch (err: any) {
                        showToast('error', err?.message || 'Update failed');
                      } finally {
                        setSavingMethods(false);
                      }
                    }}
                    className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                      m.enabled
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        : 'bg-slate-800 text-slate-400 border border-slate-700'
                    }`}
                  >
                    {m.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    disabled={savingMethods}
                    onClick={async () => {
                      setSavingMethods(true);
                      try {
                        const next = paymentMethods.filter((x) => x.id !== m.id);
                        const saved = await savePaymentMethods(next);
                        setPaymentMethods(saved);
                        showToast('success', `${m.name} deleted.`);
                      } catch (err: any) {
                        showToast('error', err?.message || 'Delete failed');
                      } finally {
                        setSavingMethods(false);
                      }
                    }}
                    className="px-3 py-1 rounded-lg bg-rose-500/15 text-rose-400 border border-rose-500/30 font-semibold cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
