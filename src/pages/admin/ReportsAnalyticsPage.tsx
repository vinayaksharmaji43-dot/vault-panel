import React, { useEffect, useState } from 'react';
import {
  Download,
} from 'lucide-react';
import {
  collection,
  getDocs,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';
import type { AdminOrderDoc } from '../../types/admin';

export const ReportsAnalyticsPage: React.FC = () => {
  const [orders, setOrders] = useState<AdminOrderDoc[]>([]);
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | 'all'>('30d');

  const { showToast } = useToast();

  const fetchReportData = async () => {
    try {
      const oSnap = await getDocs(collection(db, 'orders'));
      const oList: AdminOrderDoc[] = [];
      oSnap.forEach((d) => oList.push({ id: d.id, ...d.data() } as AdminOrderDoc));
      setOrders(oList);
    } catch (err: any) {
      showToast('error', 'Error fetching report data: ' + err.message);
    }
  };

  useEffect(() => {
    fetchReportData();
  }, []);

  // Filter by date range
  const now = Date.now();
  const filteredOrders = orders.filter((o) => {
    if (timeRange === 'all') return true;
    const createdAtSec = (o.createdAt as any)?.seconds;
    if (!createdAtSec) return true;
    const daysDiff = (now - createdAtSec * 1000) / (1000 * 3600 * 24);
    return timeRange === '7d' ? daysDiff <= 7 : daysDiff <= 30;
  });

  // Calculate aggregates
  let totalRevenue = 0;
  let totalCost = 0;
  let completedCount = 0;
  let failedCount = 0;
  let refundedCount = 0;
  let totalRefunds = 0;

  const serviceBreakdown = new Map<string, { count: number; volume: number }>();

  filteredOrders.forEach((o) => {
    const amt = o.totalAmount || 0;
    const cost =
      typeof o.providerCost === 'number' && o.providerCost > 0
        ? o.providerCost
        : Math.round((amt / 1.25) * 100) / 100;

    if (o.status === 'Completed') {
      completedCount++;
      totalRevenue += amt;
      totalCost += cost;
    } else if (o.status === 'Failed' || o.status === 'Cancelled') {
      failedCount++;
    } else if (o.status === 'Refunded') {
      refundedCount++;
      totalRefunds += amt;
    }

    const current = serviceBreakdown.get(o.serviceName) || { count: 0, volume: 0 };
    current.count++;
    current.volume += amt;
    serviceBreakdown.set(o.serviceName, current);
  });

  const grossMargin = Math.max(0, totalRevenue - totalCost);

  // CSV Export utility
  const exportOrdersCSV = () => {
    if (filteredOrders.length === 0) {
      showToast('warning', 'No records to export in the selected range.');
      return;
    }

    const headers = ['Order ID', 'User UID', 'Service', 'Quantity', 'Amount (INR)', 'Status', 'Date'];
    const rows = filteredOrders.map((o) => [
      `"${o.orderId || o.id}"`,
      `"${o.userId}"`,
      `"${o.serviceName}"`,
      o.quantity,
      o.totalAmount,
      `"${o.status}"`,
      `"${formatDate(o.createdAt)}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `vault_panel_orders_report_${timeRange}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('success', 'Orders CSV report downloaded.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Reports & Business Analytics</h1>
          <p className="text-sm text-slate-400">
            Deep-dive operational metrics, revenue & gross margin breakdown, and export data
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1 text-xs">
            <button
              onClick={() => setTimeRange('7d')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all ${
                timeRange === '7d' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              Last 7 Days
            </button>
            <button
              onClick={() => setTimeRange('30d')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all ${
                timeRange === '30d' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              Last 30 Days
            </button>
            <button
              onClick={() => setTimeRange('all')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all ${
                timeRange === 'all' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
              }`}
            >
              All Time
            </button>
          </div>

          <button
            onClick={exportOrdersCSV}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 hover:text-white transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-amber-400" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Aggregate metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] text-slate-400">Total Orders in Range</div>
          <div className="text-2xl font-bold text-white mt-1">{filteredOrders.length}</div>
          <div className="text-[10px] text-emerald-400 font-semibold mt-1">
            {completedCount} Completed ({filteredOrders.length > 0 ? Math.round((completedCount / filteredOrders.length) * 100) : 0}%)
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] text-slate-400">Revenue in Range</div>
          <div className="text-2xl font-bold text-white mt-1">{formatCurrency(totalRevenue, 'INR')}</div>
          <div className="text-[10px] text-slate-400 mt-1">Completed order gross billings</div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] text-slate-400">Estimated Gross Margin</div>
          <div className="text-2xl font-bold text-amber-400 mt-1">{formatCurrency(grossMargin, 'INR')}</div>
          <div className="text-[10px] text-slate-400 mt-1">Revenue minus Provider COGS</div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] text-slate-400">Total Refunds Issued</div>
          <div className="text-2xl font-bold text-purple-400 mt-1">{formatCurrency(totalRefunds, 'INR')}</div>
          <div className="text-[10px] text-slate-400 mt-1">{refundedCount} orders refunded</div>
        </div>
      </div>

      {/* Service volume breakdown */}
      <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-white">Top Performing Services</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="pb-2">Service Name</th>
                <th className="pb-2">Order Count</th>
                <th className="pb-2">Gross Volume (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/40">
              {Array.from(serviceBreakdown.entries()).length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-6 text-center text-slate-500">
                    No orders registered in this time period.
                  </td>
                </tr>
              ) : (
                Array.from(serviceBreakdown.entries())
                  .sort((a, b) => b[1].volume - a[1].volume)
                  .slice(0, 10)
                  .map(([name, data]) => (
                    <tr key={name} className="hover:bg-slate-800/20">
                      <td className="py-2.5 font-semibold text-white max-w-[300px] truncate">{name}</td>
                      <td className="py-2.5 font-mono text-slate-300">{data.count} orders</td>
                      <td className="py-2.5 font-mono font-bold text-amber-400">
                        {formatCurrency(data.volume, 'INR')}
                      </td>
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
