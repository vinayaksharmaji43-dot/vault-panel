import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, RefreshCw, TrendingUp, Users, Wallet } from 'lucide-react';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';
import { useToast } from '../../components/admin/ToastProvider';
import { formatCurrency } from '../../lib/formatters';
import { fetchAdminApiAnalytics } from '../../lib/apiProviderClient';

export const AdminApiAnalyticsPage: React.FC = () => {
  const { showToast } = useToast();
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminApiAnalytics();
      setData(res);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to load API analytics');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  if (loading && !data) {
    return (
      <div className="flex justify-center p-16">
        <SquareMorphLoader className="w-8 h-8 text-cyan-400" label="Loading API analytics" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <BarChart3 className="w-6 h-6 text-cyan-400" />
            API Revenue & Wallet Analytics
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Live database metrics separating earned API order revenue from prepaid wallet deposits and liability.
          </p>
        </div>
        <button
          onClick={loadAnalytics}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Revenue Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-500/15 to-cyan-500/10 border border-emerald-500/30">
          <div className="flex items-center gap-2 text-xs text-emerald-300 font-semibold">
            <TrendingUp className="w-4 h-4" />
            Total API Revenue (Earned)
          </div>
          <div className="text-2xl font-bold text-white mt-2">
            {formatCurrency(data?.totalApiRevenue || 0)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Excludes cancelled/failed orders & deposits</div>
        </div>
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-xs text-slate-400">Today's API Revenue</div>
          <div className="text-2xl font-bold text-cyan-300 mt-2">
            {formatCurrency(data?.todayApiRevenue || 0)}
          </div>
        </div>
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-xs text-slate-400">Monthly API Revenue</div>
          <div className="text-2xl font-bold text-indigo-300 mt-2">
            {formatCurrency(data?.monthlyApiRevenue || 0)}
          </div>
        </div>
      </div>

      {/* Clients & Orders */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Users className="w-3.5 h-3.5 text-cyan-400" />
            Total API Clients
          </div>
          <div className="text-2xl font-bold text-white mt-1">{data?.totalApiClients || 0}</div>
        </div>
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-xs text-slate-400">Active API Clients</div>
          <div className="text-2xl font-bold text-emerald-300 mt-1">{data?.activeApiClients || 0}</div>
        </div>
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-xs text-slate-400">Suspended API Clients</div>
          <div className="text-2xl font-bold text-amber-300 mt-1">{data?.suspendedApiClients || 0}</div>
        </div>
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-xs text-slate-400">Total API Orders</div>
          <div className="text-2xl font-bold text-white mt-1">{data?.totalApiOrders || 0}</div>
        </div>
      </div>

      {/* Wallet Liability & Flows */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Wallet className="w-3.5 h-3.5 text-emerald-400" />
            Total API Wallet Deposits
          </div>
          <div className="text-xl font-bold text-emerald-300 mt-1">
            {formatCurrency(data?.totalWalletDeposits || 0)}
          </div>
        </div>
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-xs text-slate-400">Total Wallet Deductions</div>
          <div className="text-xl font-bold text-white mt-1">
            {formatCurrency(data?.totalWalletDeductions || 0)}
          </div>
        </div>
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-xs text-slate-400">Total Wallet Refunds</div>
          <div className="text-xl font-bold text-indigo-300 mt-1">
            {formatCurrency(data?.totalWalletRefunds || 0)}
          </div>
        </div>
        <div className="p-5 rounded-2xl bg-amber-500/10 border border-amber-500/30">
          <div className="text-xs text-amber-200 font-semibold">Total API Wallet Liability</div>
          <div className="text-xl font-bold text-amber-300 mt-1">
            {formatCurrency(data?.totalWalletLiability || 0)}
          </div>
          <div className="text-[11px] text-amber-200/70 mt-1">Unspent prepaid reseller funds</div>
        </div>
      </div>
    </div>
  );
};
