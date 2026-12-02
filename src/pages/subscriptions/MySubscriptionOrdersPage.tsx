import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  MessageSquare,
  Search,
  ShoppingBag,
  Sparkles,
  AlertCircle,
  RefreshCw,
  ArrowLeft,
} from 'lucide-react';
import {
  fetchMySubscriptionOrders,
  fetchPublicSubscriptionCatalog,
} from '../../lib/subscriptionsApi';
import {
  formatSubscriptionPrice,
  getSubscriptionOrderStatusBadge,
  SUBSCRIPTION_ORDER_STATUSES,
} from '../../lib/subscriptionPricing';
import { formatDate } from '../../lib/formatters';
import { PrivateOrderChat } from '../../components/subscriptions/PrivateOrderChat';
import { TableSkeleton } from '../../components/dashboard/LoadingSkeleton';
import type {
  SubscriptionContactSettings,
  SubscriptionOrder,
  SubscriptionOrderStatus,
} from '../../types/subscriptions';

export const MySubscriptionOrdersPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [orders, setOrders] = useState<SubscriptionOrder[]>([]);
  const [contactSettings, setContactSettings] = useState<SubscriptionContactSettings | undefined>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | SubscriptionOrderStatus>('All');
  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    searchParams.get('order') || ''
  );

  const loadOrders = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [orderList, catalog] = await Promise.all([
        fetchMySubscriptionOrders(),
        fetchPublicSubscriptionCatalog().catch(() => null),
      ]);
      setOrders(orderList);
      if (catalog?.contactSettings) {
        setContactSettings(catalog.contactSettings);
      }
      setSelectedOrderId((prev) => {
        if (prev && orderList.some((o) => o.id === prev)) return prev;
        return orderList[0]?.id || '';
      });
    } catch (err: unknown) {
      if (!silent) {
        setError((err as Error)?.message || 'Failed to load your subscription orders.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders(false);
  }, [loadOrders]);

  useEffect(() => {
    const paramOrder = searchParams.get('order');
    if (paramOrder) {
      setSelectedOrderId(paramOrder);
    }
  }, [searchParams]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      const matchStatus = statusFilter === 'All' || o.status === statusFilter;
      const matchSearch =
        !q ||
        o.order_code.toLowerCase().includes(q) ||
        o.service_name_snapshot.toLowerCase().includes(q) ||
        o.plan_name_snapshot.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [orders, statusFilter, searchQuery]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  const totalUnread = useMemo(
    () => orders.reduce((acc, o) => acc + Number(o.unread_customer_count || 0), 0),
    [orders]
  );

  const handleSelectOrder = (id: string) => {
    setSelectedOrderId(id);
    setSearchParams({ order: id }, { replace: true });
    setOrders((prev) =>
      prev.map((o) => (o.id === id ? { ...o, unread_customer_count: 0 } : o))
    );
  };

  const handleOrderUpdated = useCallback((updated: SubscriptionOrder) => {
    setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
  }, []);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-white">Subscription Orders & Private Chat</h2>
            {totalUnread > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                {totalUnread} unread
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-400">
            Track your digital subscription orders and chat privately with authorized admins.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadOrders(false)}
            className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
            title="Refresh orders"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <Link
            to="/dashboard/subscriptions"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-xs font-bold text-white shadow-md shadow-indigo-600/20"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Browse Subscriptions</span>
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(['All', ...SUBSCRIPTION_ORDER_STATUSES] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                statusFilter === status
                  ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white'
                  : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Order ID or Service..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-500 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={4} />
      ) : orders.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-12 text-center space-y-3">
          <ShoppingBag className="w-10 h-10 text-slate-600 mx-auto" />
          <h3 className="text-base font-bold text-white">No subscription orders yet</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Explore our Digital Subscriptions marketplace to order verified streaming, music,
            education, design, and VPN plans.
          </p>
          <Link
            to="/dashboard/subscriptions"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 text-xs font-bold text-white"
          >
            <span>Explore Digital Subscriptions</span>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Orders List */}
          <div
            className={`lg:col-span-5 space-y-3 ${
              selectedOrder ? 'hidden lg:block' : 'block'
            }`}
          >
            {filteredOrders.length === 0 ? (
              <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-8 text-center text-xs text-slate-400">
                No orders match the current filter.
              </div>
            ) : (
              filteredOrders.map((order) => {
                const isSelected = selectedOrder?.id === order.id;
                const unread = Number(order.unread_customer_count || 0);

                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => handleSelectOrder(order.id)}
                    className={`w-full text-left rounded-2xl p-4 border transition-all cursor-pointer space-y-2.5 ${
                      isSelected
                        ? 'bg-slate-900 border-cyan-500/60 shadow-lg shadow-cyan-500/10'
                        : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-extrabold text-cyan-300">
                        {order.order_code}
                      </span>
                      <div className="flex items-center gap-2">
                        {unread > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-cyan-500 text-slate-950">
                            {unread} new
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${getSubscriptionOrderStatusBadge(
                            order.status
                          )}`}
                        >
                          {order.status}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-white">
                          {order.service_name_snapshot}
                        </div>
                        <div className="text-xs text-slate-400">
                          {order.plan_name_snapshot} • {order.plan_duration_snapshot}
                        </div>
                      </div>
                      <div className="text-sm font-extrabold text-white">
                        {formatSubscriptionPrice(order.price_snapshot, order.currency)}
                      </div>
                    </div>

                    {order.last_message_preview && (
                      <div className="text-[11px] text-slate-400 truncate pt-1 border-t border-slate-800/80 flex items-center gap-1.5">
                        <MessageSquare className="w-3 h-3 text-cyan-400 flex-shrink-0" />
                        <span className="truncate">{order.last_message_preview}</span>
                      </div>
                    )}

                    <div className="text-[10px] text-slate-500">
                      Placed {formatDate(order.created_at)} • Contact: {order.contact_method} (
                      {order.contact_info})
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Private Order Chat Pane */}
          <div className="lg:col-span-7 space-y-3">
            {selectedOrder ? (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedOrderId('')}
                  className="lg:hidden inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-400"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>All My Orders</span>
                </button>
                <PrivateOrderChat
                  key={selectedOrder.id}
                  orderId={selectedOrder.id}
                  viewerRole="customer"
                  contactSettings={contactSettings}
                  onOrderUpdated={handleOrderUpdated}
                />
              </>
            ) : (
              <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-12 text-center space-y-2">
                <MessageSquare className="w-10 h-10 text-slate-600 mx-auto" />
                <p className="text-sm font-bold text-white">Select an order to open chat</p>
                <p className="text-xs text-slate-400">
                  Each order has its own private conversation with Vault Panel admins.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
