import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  ClipboardList,
  AlertCircle,
  PlusCircle,
  LifeBuoy,
  CheckCircle2,
  Clock,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate, getOrderStatusBadge } from '../../lib/formatters';
import { fetchUserWalletAndTransactions } from '../../lib/walletApi';
import { TableSkeleton } from '../../components/dashboard/LoadingSkeleton';
import type { OrderDoc, OrderStatus } from '../../types/dashboard';

const STATUS_FILTERS: Array<'All' | OrderStatus> = [
  'All',
  'Pending',
  'Processing',
  'Completed',
  'Cancelled',
  'Failed',
  'Refunded',
];

export const MyOrdersPage: React.FC = () => {
  const { user } = useAuth();
  const [orders, setOrders] = useState<OrderDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');

  useEffect(() => {
    let active = true;

    async function fetchOrders() {
      if (!user) return;
      setLoading(true);
      setError(null);
      try {
        const { orders: loadedOrders } = await fetchUserWalletAndTransactions(user.uid);
        if (active) {
          setOrders(loadedOrders);
        }
      } catch (err) {
        if (active) {
          setError((err as Error)?.message || 'Unable to load your orders.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchOrders();
    return () => {
      active = false;
    };
  }, [user]);

  const filtered = orders.filter((order) => {
    const matchStatus = statusFilter === 'All' || order.status === statusFilter;
    const matchSearch =
      order.orderId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      order.serviceName.toLowerCase().includes(searchQuery.toLowerCase());
    return matchStatus && matchSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">My Orders</h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Track the real-time status of your submitted orders.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Order ID or Service..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-500 text-xs sm:text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setStatusFilter(status)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              statusFilter === status
                ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            {status}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={5} />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-12 text-center">
          <ClipboardList className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <h3 className="text-base font-bold text-white mb-1">No orders found</h3>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto mb-4">
            {orders.length === 0
              ? 'You have not placed any orders yet.'
              : 'No orders matched your current search or status filter.'}
          </p>
          <Link
            to="/dashboard/new-order"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Place New Order</span>
          </Link>
        </div>
      ) : (
        <div className="rounded-2xl bg-slate-900/70 border border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-800 text-slate-400 text-xs uppercase">
              <tr>
                <th className="px-5 py-3.5">Order ID</th>
                <th className="px-5 py-3.5">Service Name</th>
                <th className="px-5 py-3.5">Quantity</th>
                <th className="px-5 py-3.5">Order Amount</th>
                <th className="px-5 py-3.5">Order Date</th>
                <th className="px-5 py-3.5">Tracking &amp; Status</th>
                <th className="px-5 py-3.5 text-right">Help</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.map((order) => {
                const isDone = order.status === 'Completed';
                const isProcessing = order.status === 'Processing';
                const isBad =
                  order.status === 'Failed' ||
                  order.status === 'Cancelled' ||
                  order.status === 'Refunded';
                return (
                <tr key={order.id} className="hover:bg-slate-900/80">
                  <td className="px-5 py-4 font-mono text-xs text-cyan-300">{order.orderId}</td>
                  <td className="px-5 py-4 font-medium text-white">{order.serviceName}</td>
                  <td className="px-5 py-4 text-slate-300">{order.quantity.toLocaleString()}</td>
                  <td className="px-5 py-4 text-slate-200 font-semibold">
                    {formatCurrency(order.totalAmount)}
                  </td>
                  <td className="px-5 py-4 text-slate-400 text-xs">{formatDate(order.createdAt)}</td>
                  <td className="px-5 py-4 space-y-2">
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getOrderStatusBadge(
                        order.status
                      )}`}
                    >
                      {order.status}
                    </span>
                    {/* Compact 3-Step Order Tracking Timeline */}
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                      <span className="inline-flex items-center gap-0.5 text-emerald-400 font-semibold">
                        <Clock className="w-3 h-3" />
                        Placed
                      </span>
                      <span className={`h-0.5 w-4 rounded ${isProcessing || isDone ? 'bg-cyan-400' : isBad ? 'bg-rose-500/60' : 'bg-slate-700'}`} />
                      <span className={`inline-flex items-center gap-0.5 font-semibold ${isProcessing || isDone ? 'text-cyan-300' : isBad ? 'text-rose-400' : 'text-slate-500'}`}>
                        <Zap className="w-3 h-3" />
                        {isBad ? order.status : 'Processing'}
                      </span>
                      {!isBad && (
                        <>
                          <span className={`h-0.5 w-4 rounded ${isDone ? 'bg-emerald-400' : 'bg-slate-700'}`} />
                          <span className={`inline-flex items-center gap-0.5 font-semibold ${isDone ? 'text-emerald-400' : 'text-slate-500'}`}>
                            <CheckCircle2 className="w-3 h-3" />
                            Done
                          </span>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-4 text-right">
                    <Link
                      to={`/dashboard/support?orderId=${encodeURIComponent(order.orderId)}&service=${encodeURIComponent(order.serviceName)}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-[#2B3BFF]/25 border border-slate-700 hover:border-[#5265FF]/50 text-[11px] font-semibold text-slate-200 hover:text-white transition-colors"
                    >
                      <LifeBuoy className="w-3.5 h-3.5 text-[#7185FF]" />
                      <span>Help / Dispute</span>
                    </Link>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
