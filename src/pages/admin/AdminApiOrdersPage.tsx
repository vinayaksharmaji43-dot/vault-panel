import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ClipboardList, RefreshCw, Search } from 'lucide-react';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';
import { useToast } from '../../components/admin/ToastProvider';
import { formatCurrency, formatDate, getOrderStatusBadge } from '../../lib/formatters';
import { fetchAdminApiOrders } from '../../lib/apiProviderClient';
import { updateAdminOrderStatus } from '../../lib/walletApi';
import type { OrderStatus } from '../../types/dashboard';

const STATUS_OPTIONS: OrderStatus[] = ['Pending', 'Processing', 'Completed', 'Cancelled', 'Failed', 'Refunded'];

export const AdminApiOrdersPage: React.FC = () => {
  const { showToast } = useToast();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAdminApiOrders();
      setOrders(list);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to load API orders');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleStatusChange = async (orderId: string, status: OrderStatus) => {
    setUpdatingId(orderId);
    try {
      await updateAdminOrderStatus(orderId, status);
      showToast('success', `Order ${orderId.slice(0, 8)} updated to ${status}`);
      await loadOrders();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update order status');
    } finally {
      setUpdatingId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'All' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(o.id || '').toLowerCase().includes(q) ||
        String(o.client_order_id || '').toLowerCase().includes(q) ||
        String(o.api_client_name || '').toLowerCase().includes(q) ||
        String(o.api_client_id || '').toLowerCase().includes(q) ||
        String(o.service_name || '').toLowerCase().includes(q) ||
        String(o.target || '').toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <ClipboardList className="w-6 h-6 text-cyan-400" />
            API Orders
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            External API reseller orders integrated with SMM Zone order processing and automatic API wallet refunds.
          </p>
        </div>
        <button
          onClick={loadOrders}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {['All', 'Pending', 'Processing', 'Completed', 'Cancelled', 'Failed'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                statusFilter === st
                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order ID, client, service, link..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
          />
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-slate-900/70 border border-slate-800 overflow-hidden">
        {loading ? (
          <div className="flex justify-center p-12">
            <SquareMorphLoader className="w-7 h-7 text-cyan-400" label="Loading API orders" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">No API orders match your filter.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <th className="py-3 px-3">Internal Order ID</th>
                  <th className="py-3 px-3">API Client</th>
                  <th className="py-3 px-3">Client Order ID</th>
                  <th className="py-3 px-3">Service</th>
                  <th className="py-3 px-3">Target Link</th>
                  <th className="py-3 px-3">Qty</th>
                  <th className="py-3 px-3">Amount</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Created</th>
                  <th className="py-3 px-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-200">
                {filtered.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-800/30">
                    <td className="py-3 px-3 font-mono text-[11px]">{o.id.slice(0, 10)}...</td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-white">{o.api_client_name}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{String(o.api_client_id || '').slice(0, 10)}</div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]">{o.client_order_id || '—'}</td>
                    <td className="py-3 px-3">
                      <div className="max-w-[180px] truncate">{o.service_name}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{o.service_id}</div>
                    </td>
                    <td className="py-3 px-3 max-w-[160px] truncate text-cyan-300">{o.target}</td>
                    <td className="py-3 px-3">{o.quantity}</td>
                    <td className="py-3 px-3 font-bold">{formatCurrency(o.total_amount)}</td>
                    <td className="py-3 px-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getOrderStatusBadge(o.status)}`}>
                        {o.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[11px] text-slate-400 whitespace-nowrap">
                      {formatDate(o.created_at)}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <select
                        value={o.status}
                        disabled={updatingId === o.id}
                        onChange={(e) => handleStatusChange(o.id, e.target.value as OrderStatus)}
                        className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-white cursor-pointer"
                      >
                        {STATUS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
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
