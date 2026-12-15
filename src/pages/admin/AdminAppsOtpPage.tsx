import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  RefreshCw,
  Search,
  Smartphone,
  Sparkles,
  TrendingUp,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  adminFetchOtpOrders,
  adminFetchOtpServices,
  adminSetOtpApproval,
  adminSyncOtpServices,
  type AdminOtpOrderItem,
  type AdminOtpServiceItem,
} from '../../lib/appsOtpApi';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';

const PAGE_SIZE = 100;

export const AdminAppsOtpPage: React.FC = () => {
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<'services' | 'orders'>('services');
  const [services, setServices] = useState<AdminOtpServiceItem[]>([]);
  const [orders, setOrders] = useState<AdminOtpOrderItem[]>([]);
  const [providerBalance, setProviderBalance] = useState<number | undefined>(undefined);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [togglingCode, setTogglingCode] = useState<string | null>(null);
  const [bulkUpdating, setBulkUpdating] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'approved' | 'pending'>('all');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [svcRes, ordRes] = await Promise.all([
        adminFetchOtpServices(),
        adminFetchOtpOrders().catch(() => ({ orders: [] as AdminOtpOrderItem[] })),
      ]);
      setServices(svcRes.services || []);
      setProviderBalance(svcRes.providerBalance);
      setLastSyncedAt(svcRes.lastSyncedAt);
      setOrders(ordRes.orders || []);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to load SastaSMS OTP catalog.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await adminSyncOtpServices();
      setServices(res.services || []);
      setProviderBalance(res.providerBalance);
      setLastSyncedAt(res.lastSyncedAt);
      showToast(
        'success',
        `Synced ${res.totalServices.toLocaleString()} SastaSMS services (+45% commission applied).`
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleApproval = async (item: AdminOtpServiceItem) => {
    setTogglingCode(item.code);
    try {
      const nextApproved = !item.approved;
      const res = await adminSetOtpApproval({
        code: item.code,
        approved: nextApproved,
      });
      setServices(res.services);
      showToast(
        'success',
        `${item.name} ${nextApproved ? 'approved for Users APPs OTP' : 'hidden from Users'}.`
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Approval update failed.');
    } finally {
      setTogglingCode(null);
    }
  };

  const approvedCount = useMemo(
    () => services.filter((s) => s.approved).length,
    [services]
  );

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      if (statusFilter === 'approved' && !s.approved) return false;
      if (statusFilter === 'pending' && s.approved) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q)
      );
    });
  }, [services, search, statusFilter]);

  const displayedServices = useMemo(
    () => filteredServices.slice(0, visibleLimit),
    [filteredServices, visibleLimit]
  );

  const handleBulkApproval = async (approved: boolean) => {
    const targets = filteredServices.slice(0, 500).map((s) => s.code);
    if (targets.length === 0) return;
    setBulkUpdating(true);
    try {
      const res = await adminSetOtpApproval({ codes: targets, approved });
      setServices(res.services);
      showToast(
        'success',
        `${approved ? 'Approved' : 'Unapproved'} ${res.updatedCount} service(s).`
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Bulk update failed.');
    } finally {
      setBulkUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-lg shadow-amber-600/20">
              <Smartphone className="w-5 h-5 text-white" />
            </span>
            <span>APPs OTP (SastaSMS)</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            All SastaSMS virtual number services with +45% profit commission — only approved apps appear to users
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleSync()}
          disabled={syncing || loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:brightness-110 text-xs sm:text-sm font-bold text-white shadow-lg shadow-amber-600/20 transition-all cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Syncing SastaSMS...' : 'Sync All Services'}</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total SastaSMS Apps
          </div>
          <div className="text-2xl font-extrabold text-white mt-1">
            {services.length.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {lastSyncedAt ? `Synced ${formatDate(lastSyncedAt)}` : 'Not synced yet'}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/70 border border-emerald-500/30">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Approved (Live)</span>
          </div>
          <div className="text-2xl font-extrabold text-emerald-400 mt-1">
            {approvedCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Visible in User APPs OTP
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/70 border border-amber-500/30">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Commission Markup</span>
          </div>
          <div className="text-2xl font-extrabold text-amber-400 mt-1">+45%</div>
          <div className="text-[11px] text-slate-400 mt-1">
            Selling = Cost × 1.45
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/70 border border-cyan-500/30">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5" />
            <span>SastaSMS Balance</span>
          </div>
          <div className="text-2xl font-extrabold text-cyan-300 mt-1">
            {typeof providerBalance === 'number'
              ? formatCurrency(providerBalance, 'INR')
              : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {orders.length} recent OTP order(s)
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('services')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'services'
              ? 'bg-amber-600 text-white'
              : 'bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          All Apps &amp; Approvals ({services.length.toLocaleString()})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'orders'
              ? 'bg-amber-600 text-white'
              : 'bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          OTP Order History ({orders.length})
        </button>
      </div>

      {activeTab === 'services' ? (
        <div className="space-y-4">
          {/* Search + Status Filters + Bulk Actions */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setVisibleLimit(PAGE_SIZE);
                }}
                placeholder="Search any app (e.g., Telegram, WhatsApp, Instagram, Google, tg, wa)..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'approved', 'pending'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => {
                    setStatusFilter(f);
                    setVisibleLimit(PAGE_SIZE);
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold capitalize transition-all cursor-pointer ${
                    statusFilter === f
                      ? 'bg-slate-800 text-amber-300 border border-amber-500/40'
                      : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
                  }`}
                >
                  {f === 'all'
                    ? 'All'
                    : f === 'approved'
                    ? `Approved (${approvedCount})`
                    : `Unapproved (${services.length - approvedCount})`}
                </button>
              ))}

              {search.trim().length > 0 && filteredServices.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={bulkUpdating}
                    onClick={() => void handleBulkApproval(true)}
                    className="px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-bold text-emerald-300 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Approve Filtered ({Math.min(filteredServices.length, 500)})
                  </button>
                  <button
                    type="button"
                    disabled={bulkUpdating}
                    onClick={() => void handleBulkApproval(false)}
                    className="px-3 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-xs font-bold text-rose-300 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Hide Filtered
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Services Table */}
          <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/50 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <th className="px-5 py-3.5">App / Service</th>
                    <th className="px-5 py-3.5">SastaSMS Cost</th>
                    <th className="px-5 py-3.5">Selling Price (+45%)</th>
                    <th className="px-5 py-3.5">Your Profit</th>
                    <th className="px-5 py-3.5">Stock</th>
                    <th className="px-5 py-3.5 text-right">User Visibility</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
                        <SquareMorphLoader className="w-5 h-5 mr-2 text-amber-400" />
                        Loading SastaSMS catalog...
                      </td>
                    </tr>
                  ) : displayedServices.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
                        No matching services found.
                      </td>
                    </tr>
                  ) : (
                    displayedServices.map((s) => {
                      const profit = Math.max(0, s.sellingPrice - s.providerCost);
                      return (
                        <tr key={s.code} className="hover:bg-slate-800/40 transition-colors">
                          <td className="px-5 py-3">
                            <div className="font-bold text-white flex items-center gap-2">
                              <span>{s.name}</span>
                              {s.multiSms && (
                                <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-[10px] font-semibold text-cyan-300">
                                  Multi-SMS
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400">{s.code}</div>
                          </td>
                          <td className="px-5 py-3 font-mono text-slate-300">
                            {formatCurrency(s.providerCost, 'INR')}
                          </td>
                          <td className="px-5 py-3 font-mono font-bold text-amber-300">
                            {formatCurrency(s.sellingPrice, 'INR')}
                          </td>
                          <td className="px-5 py-3 font-mono font-bold text-emerald-400">
                            +{formatCurrency(profit, 'INR')}
                          </td>
                          <td className="px-5 py-3 text-slate-300">
                            {s.available.toLocaleString()}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              disabled={togglingCode === s.code}
                              onClick={() => void handleToggleApproval(s)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer disabled:opacity-50 ${
                                s.approved
                                  ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300'
                                  : 'bg-slate-800 hover:bg-amber-600/25 border border-slate-700 hover:border-amber-500/40 text-slate-300 hover:text-amber-200'
                              }`}
                            >
                              {togglingCode === s.code ? (
                                <SquareMorphLoader className="w-3.5 h-3.5" />
                              ) : s.approved ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5" />
                              )}
                              <span>{s.approved ? 'Approved' : 'Approve'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {filteredServices.length > displayedServices.length && (
              <div className="p-4 border-t border-slate-800 bg-slate-950/40 flex items-center justify-between text-xs text-slate-400">
                <span>
                  Showing {displayedServices.length} of {filteredServices.length.toLocaleString()} services
                </span>
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold cursor-pointer"
                >
                  Load {Math.min(PAGE_SIZE, filteredServices.length - displayedServices.length)} More
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <th className="px-5 py-3.5">Order / App</th>
                  <th className="px-5 py-3.5">User</th>
                  <th className="px-5 py-3.5">Phone Number</th>
                  <th className="px-5 py-3.5">OTP Code</th>
                  <th className="px-5 py-3.5">Price / Profit</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                      No OTP orders placed yet.
                    </td>
                  </tr>
                ) : (
                  orders.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-800/40">
                      <td className="px-5 py-3">
                        <div className="font-bold text-white">
                          {o.countryFlag} {o.serviceName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">{o.id}</div>
                      </td>
                      <td className="px-5 py-3 text-slate-300">{o.userEmail || o.userId}</td>
                      <td className="px-5 py-3 font-mono text-cyan-300">{o.phoneNumber}</td>
                      <td className="px-5 py-3 font-mono font-bold text-emerald-300">
                        {o.smsCode || '—'}
                      </td>
                      <td className="px-5 py-3">
                        <div className="font-bold text-white">
                          {formatCurrency(o.sellingPrice, 'INR')}
                        </div>
                        <div className="text-[11px] text-emerald-400">
                          +{formatCurrency(o.profit, 'INR')} ({o.markupPercent || 45}%)
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                            o.status === 'received' || o.status === 'completed'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : o.status === 'cancelled' || o.status === 'expired'
                              ? 'bg-rose-500/15 text-rose-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {o.status === 'cancelled' || o.status === 'expired' ? (
                            <XCircle className="w-3 h-3" />
                          ) : null}
                          {o.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-slate-400">{formatDate(o.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
