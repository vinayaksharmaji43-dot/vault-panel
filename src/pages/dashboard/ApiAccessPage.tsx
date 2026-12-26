import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Check,
  Code2,
  Copy,
  CreditCard,
  ExternalLink,
  Globe,
  KeyRound,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';
import { useToast } from '../../components/admin/ToastProvider';
import { formatCurrency, formatDate, getOrderStatusBadge } from '../../lib/formatters';
import {
  createApiWalletFamPayDeposit,
  fetchUserApiAccessDashboard,
  generateUserApiKey,
  revokeUserApiKeyRequest,
  updateUserApiProfile,
  verifyApiWalletBinanceDeposit,
  verifyApiWalletFamPayDeposit,
  type UserApiAccessData,
} from '../../lib/apiProviderClient';
import { fetchBinanceSettings } from '../../lib/walletApi';
import type { BinanceSettings } from '../../lib/binanceGateway';
import type { OrderStatus } from '../../types/dashboard';

type TabId = 'overview' | 'keys' | 'wallet' | 'orders' | 'transactions' | 'logs' | 'docs';

const API_ENDPOINT_URL = 'https://smmzone.isroot.in/api/v2';

const CopyButton: React.FC<{ value: string; label?: string }> = ({ value, label = 'Copy' }) => {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };
  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
        copied
          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
          : 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300 hover:text-white'
      }`}
    >
      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
      <span>{copied ? 'Copied' : label}</span>
    </button>
  );
};

export const ApiAccessPage: React.FC = () => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<UserApiAccessData | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Key management state
  const [revealedKeyOnce, setRevealedKeyOnce] = useState<string | null>(null);
  const [keyActionLoading, setKeyActionLoading] = useState(false);
  const [websiteDomain, setWebsiteDomain] = useState('');
  const [clientName, setClientName] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Orders & logs filter
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('All');

  // API Wallet recharge state
  const [rechargeMethod, setRechargeMethod] = useState<'fampay_qr' | 'fampay_invoice' | 'binance'>('fampay_qr');
  const [rechargeAmount, setRechargeAmount] = useState('500');
  const [rechargeLoading, setRechargeLoading] = useState(false);
  const [activeQr, setActiveQr] = useState<{
    transactionId: string;
    qrImage?: string;
    upiUri?: string;
    paymentUrl?: string;
    amount: number;
  } | null>(null);
  const [utrInput, setUtrInput] = useState('');
  const [verifyingUtr, setVerifyingUtr] = useState(false);
  const [binanceSettings, setBinanceSettings] = useState<BinanceSettings | null>(null);
  const [binanceMode, setBinanceMode] = useState<'pay' | 'deposit'>('pay');
  const [binanceRef, setBinanceRef] = useState('');
  const [binanceUsdt, setBinanceUsdt] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchUserApiAccessDashboard();
      setData(res);
      setWebsiteDomain(res.client.website_domain || '');
      setClientName(res.client.client_name || '');
    } catch (err: any) {
      setError(err?.message || 'Failed to load API Access dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
    void fetchBinanceSettings().then(setBinanceSettings).catch(() => {});
  }, [loadDashboard]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateUserApiProfile({ clientName, websiteDomain });
      showToast('success', 'API client profile updated');
      await loadDashboard();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleGenerateKey = async () => {
    setKeyActionLoading(true);
    try {
      const res = await generateUserApiKey(websiteDomain);
      setRevealedKeyOnce(res.apiKey);
      showToast('success', 'New API key generated! Copy it now — it will not be shown again.');
      await loadDashboard();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to generate API key');
    } finally {
      setKeyActionLoading(false);
    }
  };

  const handleRevokeKey = async () => {
    if (!window.confirm('Revoke your active API key? Connected panels will immediately stop working until you generate a new key.')) {
      return;
    }
    setKeyActionLoading(true);
    try {
      await revokeUserApiKeyRequest();
      setRevealedKeyOnce(null);
      showToast('success', 'API key revoked');
      await loadDashboard();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to revoke API key');
    } finally {
      setKeyActionLoading(false);
    }
  };

  const handleCreateFamPayRecharge = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(rechargeAmount);
    if (!Number.isFinite(amt) || amt < 10) {
      showToast('error', 'Enter a valid amount (minimum ₹10)');
      return;
    }
    setRechargeLoading(true);
    try {
      const mode = rechargeMethod === 'fampay_invoice' ? 'invoice' : 'qr';
      const res = await createApiWalletFamPayDeposit({
        amount: amt,
        mode,
        customerName: data?.client.client_name,
      });
      setActiveQr({
        transactionId: res.data.transactionId,
        qrImage: res.data.qrImage,
        upiUri: res.data.upiUri,
        paymentUrl: res.data.paymentUrl,
        amount: res.data.amount,
      });
      showToast('success', 'Payment request created. Complete payment and verify below.');
      await loadDashboard();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to initiate API wallet recharge');
    } finally {
      setRechargeLoading(false);
    }
  };

  const handleVerifyFamPay = async () => {
    if (!activeQr && !utrInput.trim()) {
      showToast('error', 'Enter your 12-digit UTR or initiate a payment first.');
      return;
    }
    setVerifyingUtr(true);
    try {
      const res = await verifyApiWalletFamPayDeposit({
        transactionId: activeQr?.transactionId,
        utr: utrInput.trim() || undefined,
      });
      if (res.credited || res.alreadyCredited) {
        showToast('success', res.message || 'API wallet credited!');
        setActiveQr(null);
        setUtrInput('');
        await loadDashboard();
      } else {
        showToast('info', res.message || `Payment status: ${res.status}`);
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Verification failed');
    } finally {
      setVerifyingUtr(false);
    }
  };

  const handleVerifyBinance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!binanceRef.trim()) {
      showToast('error', 'Enter your Binance Order ID / TxID');
      return;
    }
    setVerifyingUtr(true);
    try {
      const res = await verifyApiWalletBinanceDeposit({
        mode: binanceMode,
        referenceId: binanceRef.trim(),
        amountUsdt: binanceUsdt ? Number(binanceUsdt) : undefined,
      });
      showToast('success', res.message || 'Binance verification submitted');
      setBinanceRef('');
      setBinanceUsdt('');
      await loadDashboard();
    } catch (err: any) {
      showToast('error', err?.message || 'Binance verification failed');
    } finally {
      setVerifyingUtr(false);
    }
  };

  const filteredOrders = useMemo(() => {
    const list = data?.orders || [];
    const q = orderSearch.trim().toLowerCase();
    return list.filter((o) => {
      if (orderStatusFilter !== 'All' && o.status !== orderStatusFilter) return false;
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        (o.client_order_id || '').toLowerCase().includes(q) ||
        o.service_name.toLowerCase().includes(q) ||
        o.target.toLowerCase().includes(q)
      );
    });
  }, [data?.orders, orderSearch, orderStatusFilter]);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="flex flex-col items-center gap-3 text-xs font-semibold text-slate-400">
          <SquareMorphLoader className="w-8 h-8 text-cyan-400" label="Loading API Access" />
          <span>Loading API Provider Dashboard...</span>
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="p-6 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-200 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
          <span className="text-sm font-medium">{error}</span>
        </div>
        <button
          onClick={loadDashboard}
          className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-xs font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const client = data!.client;
  const wallet = data!.wallet;
  const activeCred = data!.activeCredential;

  const tabs: Array<{ id: TabId; label: string; icon: React.ElementType }> = [
    { id: 'overview', label: 'API Dashboard', icon: Sparkles },
    { id: 'keys', label: 'API Key', icon: KeyRound },
    { id: 'wallet', label: 'API Wallet', icon: Wallet },
    { id: 'orders', label: 'API Orders', icon: Package },
    { id: 'transactions', label: 'Transactions', icon: CreditCard },
    { id: 'logs', label: 'Usage Logs', icon: Activity },
    { id: 'docs', label: 'API Docs', icon: BookOpen },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/25 text-cyan-300 text-xs font-semibold mb-2">
            <Code2 className="w-3.5 h-3.5" />
            <span>SMM Zone API Provider</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">API Access & Reseller Portal</h1>
          <p className="text-sm text-slate-400 mt-1">
            Connect your SMM panel to SMM Zone, manage your separate prepaid API wallet, and monitor API orders.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <span
            className={`px-3 py-1.5 rounded-full text-xs font-bold border uppercase tracking-wider ${
              client.status === 'active'
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                : client.status === 'suspended'
                ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
            }`}
          >
            API Status: {client.status}
          </span>
          <button
            onClick={loadDashboard}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-800">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                isActive
                  ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* One-Time API Key Reveal Banner */}
      {revealedKeyOnce && (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/40 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
              <ShieldCheck className="w-5 h-5" />
              <span>Your New API Key (Shown Once Only!)</span>
            </div>
            <CopyButton value={revealedKeyOnce} label="Copy API Key" />
          </div>
          <p className="text-xs text-emerald-200/80">
            Save this key securely in your SMM panel settings. For your security, we only store a cryptographic hash and will never display this complete key again.
          </p>
          <div className="p-3 rounded-xl bg-slate-950/90 border border-emerald-500/30 font-mono text-xs text-emerald-300 break-all select-all">
            {revealedKeyOnce}
          </div>
        </div>
      )}

      {/* TAB 1: API DASHBOARD */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
              <div className="text-xs text-slate-400 font-medium">API Wallet Balance</div>
              <div className="text-2xl font-bold text-cyan-300 mt-1">
                {formatCurrency(wallet.available_balance, wallet.currency)}
              </div>
              <div className="text-[11px] text-slate-500 mt-2">Separate prepaid API balance</div>
            </div>
            <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
              <div className="text-xs text-slate-400 font-medium">Total API Orders</div>
              <div className="text-2xl font-bold text-white mt-1">{data!.orders.length}</div>
              <div className="text-[11px] text-slate-500 mt-2">
                Spent: {formatCurrency(wallet.total_spending, wallet.currency)}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
              <div className="text-xs text-slate-400 font-medium">Total API Deposits</div>
              <div className="text-2xl font-bold text-emerald-300 mt-1">
                {formatCurrency(wallet.total_deposits, wallet.currency)}
              </div>
              <div className="text-[11px] text-slate-500 mt-2">
                Refunds: {formatCurrency(wallet.total_refunds, wallet.currency)}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
              <div className="text-xs text-slate-400 font-medium">Active API Key</div>
              <div className="text-sm font-mono font-bold text-white mt-2">
                {activeCred ? activeCred.key_prefix : 'No active key'}
              </div>
              <div className="text-[11px] text-slate-500 mt-2">
                {activeCred?.last_used_at
                  ? `Last used: ${formatDate(activeCred.last_used_at)}`
                  : 'Never used yet'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Quick Connection Details */}
            <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Globe className="w-4 h-4 text-cyan-400" />
                API Connection Endpoint
              </h2>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                <code className="text-xs text-cyan-300 font-mono truncate">{API_ENDPOINT_URL}</code>
                <CopyButton value={API_ENDPOINT_URL} />
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                  <div className="text-slate-400">API Client ID</div>
                  <div className="font-mono text-slate-200 mt-1 truncate">{client.id}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                  <div className="text-slate-400">Last Activity</div>
                  <div className="text-slate-200 mt-1">
                    {client.last_activity_at ? formatDate(client.last_activity_at) : 'No requests yet'}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  onClick={() => setActiveTab('keys')}
                  className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  Manage API Key
                </button>
                <button
                  onClick={() => setActiveTab('wallet')}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold border border-slate-700 cursor-pointer"
                >
                  Recharge API Wallet
                </button>
                <button
                  onClick={() => setActiveTab('docs')}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 cursor-pointer"
                >
                  View API Docs
                </button>
              </div>
            </div>

            {/* Connected Website / Profile */}
            <form
              onSubmit={handleSaveProfile}
              className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4"
            >
              <h2 className="text-base font-bold text-white">Connected Panel Details</h2>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                  Client / Panel Name
                </label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500"
                  placeholder="My SMM Panel"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                  Connected Website / Domain
                </label>
                <input
                  type="text"
                  value={websiteDomain}
                  onChange={(e) => setWebsiteDomain(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500"
                  placeholder="example-smm.com"
                />
              </div>
              <button
                type="submit"
                disabled={savingProfile}
                className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {savingProfile ? 'Saving...' : 'Save Panel Details'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: API KEY MANAGEMENT */}
      {activeTab === 'keys' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-white">My API Key</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Keys are generated with 192-bit cryptographic randomness and stored as SHA-256 hashes.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleGenerateKey}
                  disabled={keyActionLoading || client.status !== 'active'}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <KeyRound className="w-4 h-4" />
                  {activeCred ? 'Regenerate API Key' : 'Generate API Key'}
                </button>
                {activeCred && (
                  <button
                    type="button"
                    onClick={handleRevokeKey}
                    disabled={keyActionLoading}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" />
                    Revoke Key
                  </button>
                )}
              </div>
            </div>

            {activeCred ? (
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-400">Active Key Prefix (Masked)</div>
                  <div className="font-mono text-sm font-bold text-emerald-300 mt-1">
                    {activeCred.key_prefix}
                  </div>
                </div>
                <div className="text-xs text-slate-400 space-y-1 sm:text-right">
                  <div>Created: {formatDate(activeCred.created_at)}</div>
                  <div>
                    Last Used: {activeCred.last_used_at ? formatDate(activeCred.last_used_at) : 'Never'}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center gap-2.5">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                <span>You do not have an active API key. Click "Generate API Key" above to create one.</span>
              </div>
            )}
          </div>

          <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
            <h3 className="text-sm font-bold text-white mb-3">Credential History</h3>
            {data!.credentials.length === 0 ? (
              <p className="text-xs text-slate-500">No API keys generated yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-4">Key Prefix</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Created</th>
                      <th className="py-2 pr-4">Last Used</th>
                      <th className="py-2">Revoked</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {data!.credentials.map((c) => (
                      <tr key={c.id} className="text-slate-300">
                        <td className="py-2.5 pr-4 font-mono">{c.key_prefix}</td>
                        <td className="py-2.5 pr-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              c.status === 'active'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {c.status}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4">{formatDate(c.created_at)}</td>
                        <td className="py-2.5 pr-4">{c.last_used_at ? formatDate(c.last_used_at) : '—'}</td>
                        <td className="py-2.5">{c.revoked_at ? formatDate(c.revoked_at) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: API WALLET & RECHARGE */}
      {activeTab === 'wallet' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-gradient-to-br from-cyan-500/15 to-indigo-500/10 border border-cyan-500/30">
              <div className="text-xs text-cyan-200 font-medium">Available API Balance</div>
              <div className="text-2xl font-bold text-white mt-1">
                {formatCurrency(wallet.available_balance, wallet.currency)}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
              <div className="text-xs text-slate-400">Total Deposited</div>
              <div className="text-xl font-bold text-emerald-300 mt-1">
                {formatCurrency(wallet.total_deposits, wallet.currency)}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
              <div className="text-xs text-slate-400">Total API Spending</div>
              <div className="text-xl font-bold text-white mt-1">
                {formatCurrency(wallet.total_spending, wallet.currency)}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
              <div className="text-xs text-slate-400">Total Refunds</div>
              <div className="text-xl font-bold text-indigo-300 mt-1">
                {formatCurrency(wallet.total_refunds, wallet.currency)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Recharge Form */}
            <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-cyan-400" />
                Recharge Separate API Wallet
              </h2>
              <p className="text-xs text-slate-400">
                Funds added here are credited exclusively to your API Wallet and remain separate from your normal website wallet.
              </p>

              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'fampay_qr' as const, label: 'UPI QR (Instant)' },
                  { id: 'fampay_invoice' as const, label: 'UPI Payment Link' },
                  ...(binanceSettings?.enabled ? [{ id: 'binance' as const, label: 'Binance Pay / USDT' }] : []),
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setRechargeMethod(m.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                      rechargeMethod === m.id
                        ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {rechargeMethod !== 'binance' ? (
                <div className="space-y-4">
                  <form onSubmit={handleCreateFamPayRecharge} className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1">Amount (INR)</label>
                      <input
                        type="number"
                        min={10}
                        step="1"
                        value={rechargeAmount}
                        onChange={(e) => setRechargeAmount(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={rechargeLoading}
                      className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {rechargeLoading ? 'Generating...' : 'Generate Payment'}
                    </button>
                  </form>

                  {activeQr && (
                    <div className="p-4 rounded-xl bg-slate-950 border border-cyan-500/30 space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">Order: {activeQr.transactionId}</span>
                        <span className="font-bold text-cyan-300">₹{activeQr.amount}</span>
                      </div>
                      {activeQr.qrImage && (
                        <img
                          src={activeQr.qrImage}
                          alt="UPI QR"
                          className="w-44 h-44 mx-auto rounded-xl bg-white p-2"
                        />
                      )}
                      {activeQr.paymentUrl && (
                        <a
                          href={activeQr.paymentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs text-cyan-300 hover:underline"
                        >
                          Open Payment Link <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={utrInput}
                          onChange={(e) => setUtrInput(e.target.value)}
                          placeholder="Enter 12-digit UTR (optional)"
                          className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={handleVerifyFamPay}
                          disabled={verifyingUtr}
                          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          {verifyingUtr ? 'Verifying...' : 'Verify Payment'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={handleVerifyBinance} className="space-y-3">
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 space-y-1">
                    <div>Pay ID: <span className="font-mono text-cyan-300">{binanceSettings?.payId || '—'}</span></div>
                    <div>TRC20: <span className="font-mono text-cyan-300 break-all">{binanceSettings?.usdtTrc20Address || '—'}</span></div>
                    <div>Rate: 1 USDT = ₹{binanceSettings?.usdtInrRate || 88}</div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setBinanceMode('pay')}
                      className={`flex-1 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                        binanceMode === 'pay' ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300' : 'bg-slate-950 border-slate-800 text-slate-400'
                      }`}
                    >
                      Binance Pay ID
                    </button>
                    <button
                      type="button"
                      onClick={() => setBinanceMode('deposit')}
                      className={`flex-1 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                        binanceMode === 'deposit' ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300' : 'bg-slate-950 border-slate-800 text-slate-400'
                      }`}
                    >
                      On-Chain TxID
                    </button>
                  </div>
                  <input
                    type="text"
                    value={binanceRef}
                    onChange={(e) => setBinanceRef(e.target.value)}
                    placeholder="Binance Order ID / TxID"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={binanceUsdt}
                    onChange={(e) => setBinanceUsdt(e.target.value)}
                    placeholder="USDT Amount (optional)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={verifyingUtr}
                    className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {verifyingUtr ? 'Verifying...' : 'Verify Binance Payment'}
                  </button>
                </form>
              )}
            </div>

            {/* Recharge History */}
            <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
              <h2 className="text-base font-bold text-white">API Wallet Recharge History</h2>
              {data!.recharges.length === 0 ? (
                <p className="text-xs text-slate-500">No API wallet recharges yet.</p>
              ) : (
                <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                  {data!.recharges.map((r) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-white">{r.gateway}</div>
                        <div className="text-slate-400 font-mono text-[11px]">{r.payment_reference || r.gateway_order_id}</div>
                        <div className="text-slate-500 text-[11px]">{formatDate(r.created_at)}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-white">{formatCurrency(r.amount, r.currency)}</div>
                        <span
                          className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            r.status === 'Success'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : r.status === 'Pending'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {r.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: API ORDERS */}
      {activeTab === 'orders' && (
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-bold text-white">API Orders ({filteredOrders.length})</h2>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search ID, service, link..."
                  className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <select
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              >
                {['All', 'Pending', 'Processing', 'Completed', 'Cancelled', 'Failed'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No API orders found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3">Order ID</th>
                    <th className="py-2 pr-3">Client Order ID</th>
                    <th className="py-2 pr-3">Service</th>
                    <th className="py-2 pr-3">Link</th>
                    <th className="py-2 pr-3">Qty</th>
                    <th className="py-2 pr-3">Charge</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredOrders.map((o) => (
                    <tr key={o.id} className="text-slate-300">
                      <td className="py-2.5 pr-3 font-mono text-[11px]">{o.id.slice(0, 10)}...</td>
                      <td className="py-2.5 pr-3 font-mono text-[11px]">{o.client_order_id || '—'}</td>
                      <td className="py-2.5 pr-3 max-w-[180px] truncate">{o.service_name}</td>
                      <td className="py-2.5 pr-3 max-w-[160px] truncate text-cyan-300">{o.target}</td>
                      <td className="py-2.5 pr-3">{o.quantity}</td>
                      <td className="py-2.5 pr-3 font-semibold">{formatCurrency(o.total_amount)}</td>
                      <td className="py-2.5 pr-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getOrderStatusBadge(o.status as OrderStatus)}`}>
                          {o.status}
                        </span>
                      </td>
                      <td className="py-2.5 whitespace-nowrap">{formatDate(o.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: API TRANSACTIONS */}
      {activeTab === 'transactions' && (
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
          <h2 className="text-base font-bold text-white">API Wallet Transaction History</h2>
          {data!.transactions.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No API wallet transactions yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3">Reference ID</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Balance After</th>
                    <th className="py-2 pr-3">Description</th>
                    <th className="py-2">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {data!.transactions.map((tx) => {
                    const isCredit = tx.type === 'deposit' || tx.type === 'refund' || tx.type === 'admin_credit';
                    return (
                      <tr key={tx.id} className="text-slate-300">
                        <td className="py-2.5 pr-3 font-mono text-[11px]">{tx.reference_id}</td>
                        <td className="py-2.5 pr-3 uppercase text-[10px] font-bold">{tx.type}</td>
                        <td className={`py-2.5 pr-3 font-bold ${isCredit ? 'text-emerald-300' : 'text-rose-300'}`}>
                          {isCredit ? '+' : '-'}{formatCurrency(tx.amount)}
                        </td>
                        <td className="py-2.5 pr-3">{formatCurrency(tx.balance_after)}</td>
                        <td className="py-2.5 pr-3 max-w-[260px] truncate">{tx.description || '—'}</td>
                        <td className="py-2.5 whitespace-nowrap">{formatDate(tx.created_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: API USAGE LOGS */}
      {activeTab === 'logs' && (
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
          <h2 className="text-base font-bold text-white">API Request & Usage Logs</h2>
          {data!.logs.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No API requests logged yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">HTTP Status</th>
                    <th className="py-2 pr-3">Latency</th>
                    <th className="py-2 pr-3">IP Address</th>
                    <th className="py-2 pr-3">Error</th>
                    <th className="py-2">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {data!.logs.map((l) => (
                    <tr key={l.id} className="text-slate-300">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-cyan-300">{l.action}</td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            l.response_status < 400
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {l.response_status}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3">{l.response_time_ms} ms</td>
                      <td className="py-2.5 pr-3 font-mono text-[11px]">{l.request_ip || '—'}</td>
                      <td className="py-2.5 pr-3 text-rose-300">{l.error_code ? `${l.error_code}: ${l.error_message || ''}` : '—'}</td>
                      <td className="py-2.5 whitespace-nowrap">{formatDate(l.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 7: API DOCUMENTATION */}
      {activeTab === 'docs' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
            <h2 className="text-lg font-bold text-white">SMM Zone API v2 Documentation</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Our API follows the standard SMM panel v2 specification. Connect any SMM panel (PerfectPanel, SmartPanel, ChildPanel, custom PHP/Node/Python clients) using your API key.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <div className="text-slate-400">API URL</div>
                  <div className="font-mono text-cyan-300 mt-0.5">{API_ENDPOINT_URL}</div>
                </div>
                <CopyButton value={API_ENDPOINT_URL} />
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-slate-400">HTTP Method</div>
                <div className="font-mono text-white mt-0.5">POST (form-urlencoded or JSON)</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-slate-400">Response Format</div>
                <div className="font-mono text-white mt-0.5">application/json</div>
              </div>
            </div>
          </div>

          {[
            {
              title: '1. Get Services (action=services)',
              params: 'key (required), action="services"',
              req: `curl -X POST ${API_ENDPOINT_URL} \\\n  -d "key=YOUR_API_KEY" \\\n  -d "action=services"`,
              res: `[\n  {\n    "service": "svc_ig_followers",\n    "name": "Instagram Followers [High Quality]",\n    "type": "Default",\n    "category": "Instagram",\n    "rate": "45.00",\n    "min": "100",\n    "max": "50000",\n    "description": "Fast delivery",\n    "refill": false,\n    "cancel": true\n  }\n]`,
            },
            {
              title: '2. Add Order (action=add)',
              params: 'key, action="add", service, link, quantity, client_order_id (optional idempotency)',
              req: `curl -X POST ${API_ENDPOINT_URL} \\\n  -d "key=YOUR_API_KEY" \\\n  -d "action=add" \\\n  -d "service=svc_ig_followers" \\\n  -d "link=https://instagram.com/username" \\\n  -d "quantity=1000"`,
              res: `{\n  "order": "8c4b1e72-9d0a-4a51-9b1f-123456789abc",\n  "charge": "45.00",\n  "currency": "INR"\n}`,
            },
            {
              title: '3. Order Status (action=status)',
              params: 'key, action="status", order',
              req: `curl -X POST ${API_ENDPOINT_URL} \\\n  -d "key=YOUR_API_KEY" \\\n  -d "action=status" \\\n  -d "order=8c4b1e72-9d0a-4a51-9b1f-123456789abc"`,
              res: `{\n  "order": "8c4b1e72-9d0a-4a51-9b1f-123456789abc",\n  "charge": "45.00",\n  "start_count": "0",\n  "status": "Processing",\n  "remains": "1000",\n  "currency": "INR"\n}`,
            },
            {
              title: '4. Multiple Order Status (action=orders, max 100 IDs)',
              params: 'key, action="orders", orders (comma-separated IDs)',
              req: `curl -X POST ${API_ENDPOINT_URL} \\\n  -d "key=YOUR_API_KEY" \\\n  -d "action=orders" \\\n  -d "orders=ORDER_ID_1,ORDER_ID_2"`,
              res: `{\n  "ORDER_ID_1": { "charge": "45.00", "start_count": "0", "status": "Completed", "remains": "0", "currency": "INR" },\n  "ORDER_ID_2": { "error": "Incorrect order ID" }\n}`,
            },
            {
              title: '5. Wallet Balance (action=balance)',
              params: 'key, action="balance"',
              req: `curl -X POST ${API_ENDPOINT_URL} \\\n  -d "key=YOUR_API_KEY" \\\n  -d "action=balance"`,
              res: `{\n  "balance": "1250.50",\n  "currency": "INR"\n}`,
            },
          ].map((doc) => (
            <div key={doc.title} className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">{doc.title}</h3>
                <CopyButton value={doc.req} label="Copy cURL" />
              </div>
              <div className="text-xs text-slate-400">Parameters: <span className="text-slate-200">{doc.params}</span></div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <pre className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono text-cyan-300 overflow-x-auto">{doc.req}</pre>
                <pre className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono text-emerald-300 overflow-x-auto">{doc.res}</pre>
              </div>
            </div>
          ))}

          {/* Error Codes */}
          <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-white">Standard Error Codes</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {[
                ['INVALID_API_KEY (401)', 'Missing, invalid, or revoked API key'],
                ['CLIENT_SUSPENDED (403)', 'API client account is suspended or revoked'],
                ['INSUFFICIENT_BALANCE (402)', 'API wallet balance is lower than order total'],
                ['SERVICE_UNAVAILABLE (400)', 'Service is not enabled or unavailable for API'],
                ['QUANTITY_OUT_OF_RANGE (400)', 'Quantity outside API min/max limits'],
                ['DUPLICATE_ORDER (409)', 'Duplicate client_order_id / idempotency key'],
                ['ORDER_NOT_FOUND (404)', 'Order does not exist or belongs to another client'],
                ['RATE_LIMITED (429)', 'Too many requests; retry after Retry-After seconds'],
              ].map(([code, desc]) => (
                <div key={code} className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex justify-between gap-2">
                  <span className="font-mono text-rose-300 font-semibold">{code}</span>
                  <span className="text-slate-400 text-right">{desc}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
