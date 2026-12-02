import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  MessageSquare,
  StickyNote,
  RefreshCw,
  Trash2,
  Plus,
  Copy,
  User,
  Calendar,
  Loader2,
  ArrowLeft,
} from 'lucide-react';
import { useToast } from '../../components/admin/ToastProvider';
import {
  addAdminOrderNote,
  deleteAdminOrderNote,
  fetchAdminOrderNotes,
  fetchAdminSubscriptionCatalog,
  fetchAdminSubscriptionOrders,
  updateAdminSubscriptionOrderStatus,
} from '../../lib/subscriptionsApi';
import {
  formatSubscriptionPrice,
  getSubscriptionOrderStatusBadge,
  SUBSCRIPTION_ORDER_STATUSES,
} from '../../lib/subscriptionPricing';
import { formatDate } from '../../lib/formatters';
import { PrivateOrderChat } from '../../components/subscriptions/PrivateOrderChat';
import type {
  SubscriptionOrder,
  SubscriptionOrderNote,
  SubscriptionOrderStatus,
  SubscriptionService,
} from '../../types/subscriptions';

export const AdminSubscriptionOrdersPage: React.FC = () => {
  const { showToast } = useToast();

  const [orders, setOrders] = useState<SubscriptionOrder[]>([]);
  const [services, setServices] = useState<SubscriptionService[]>([]);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState<'All' | SubscriptionOrderStatus>('All');
  const [serviceFilter, setServiceFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [inspectorTab, setInspectorTab] = useState<'chat' | 'notes'>('chat');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Admin-only internal notes
  const [notes, setNotes] = useState<SubscriptionOrderNote[]>([]);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [orderList, catalog] = await Promise.all([
        fetchAdminSubscriptionOrders(),
        fetchAdminSubscriptionCatalog().catch(() => null),
      ]);
      setOrders(orderList);
      if (catalog?.services) setServices(catalog.services);
      setSelectedOrderId((prev) => {
        if (prev && orderList.some((o) => o.id === prev)) return prev;
        return orderList[0]?.id || '';
      });
    } catch (err: unknown) {
      showToast('error', (err as Error)?.message || 'Failed to load subscription orders.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const loadNotesForOrder = useCallback(
    async (orderId: string) => {
      if (!orderId) return;
      setLoadingNotes(true);
      try {
        const list = await fetchAdminOrderNotes(orderId);
        setNotes(list);
      } catch (err: unknown) {
        showToast('error', (err as Error)?.message || 'Failed to load internal notes.');
      } finally {
        setLoadingNotes(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (selectedOrderId && inspectorTab === 'notes') {
      loadNotesForOrder(selectedOrderId);
    }
  }, [selectedOrderId, inspectorTab, loadNotesForOrder]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { All: orders.length };
    for (const st of SUBSCRIPTION_ORDER_STATUSES) counts[st] = 0;
    for (const o of orders) {
      counts[o.status] = (counts[o.status] || 0) + 1;
    }
    return counts;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      const matchStatus = statusFilter === 'All' || o.status === statusFilter;
      const matchSvc = serviceFilter === 'All' || o.service_id === serviceFilter;
      const matchSearch =
        !q ||
        o.order_code.toLowerCase().includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        (o.user_email || '').toLowerCase().includes(q) ||
        o.contact_info.toLowerCase().includes(q) ||
        o.service_name_snapshot.toLowerCase().includes(q);
      return matchStatus && matchSvc && matchSearch;
    });
  }, [orders, statusFilter, serviceFilter, searchQuery]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  const handleSelectOrder = (id: string) => {
    setSelectedOrderId(id);
    setOrders((prev) =>
      prev.map((o) => (o.id === id ? { ...o, unread_admin_count: 0 } : o))
    );
  };

  const handleStatusChange = async (newStatus: SubscriptionOrderStatus) => {
    if (!selectedOrder) return;
    setUpdatingStatus(true);
    try {
      const updated = await updateAdminSubscriptionOrderStatus(selectedOrder.id, newStatus);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      showToast('success', `Order ${updated.order_code} marked as "${newStatus}".`);
    } catch (err: unknown) {
      showToast('error', (err as Error)?.message || 'Failed to update status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || !noteDraft.trim()) return;
    setSavingNote(true);
    try {
      const created = await addAdminOrderNote(selectedOrder.id, noteDraft.trim());
      setNotes((prev) => [created, ...prev]);
      setNoteDraft('');
      showToast('success', 'Internal admin note saved.');
    } catch (err: unknown) {
      showToast('error', (err as Error)?.message || 'Failed to add internal note.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    try {
      await deleteAdminOrderNote(noteId);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      showToast('success', 'Note removed.');
    } catch (err: unknown) {
      showToast('error', (err as Error)?.message || 'Failed to delete note.');
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text).then(() => {
      showToast('info', `${label} copied to clipboard.`);
    });
  };

  const handleOrderUpdated = useCallback((updated: SubscriptionOrder) => {
    setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
  }, []);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Subscription Order Management
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Manage customer subscription orders, update fulfillment status, reply in private order
            chats, and keep internal admin notes.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-200 cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Orders</span>
        </button>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(['All', ...SUBSCRIPTION_ORDER_STATUSES] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              statusFilter === st
                ? 'bg-gradient-to-r from-amber-600 to-orange-600 text-white shadow-md shadow-amber-600/20'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            <span>{st === 'All' ? 'All Orders' : st}</span>
            <span className="px-1.5 py-0.2 rounded-full bg-black/25 text-[10px]">
              {statusCounts[st] ?? 0}
            </span>
          </button>
        ))}
      </div>

      {/* Search & Service Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Order ID, customer, email, or contact..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none"
          />
        </div>

        <select
          value={serviceFilter}
          onChange={(e) => setServiceFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs sm:text-sm text-white focus:outline-none"
        >
          <option value="All">All Services</option>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
          <span>Loading subscription orders...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Orders List */}
          <div
            className={`xl:col-span-5 space-y-3 ${
              selectedOrder ? 'hidden xl:block' : 'block'
            }`}
          >
            {filteredOrders.length === 0 ? (
              <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-10 text-center text-xs text-slate-400">
                No subscription orders match the current filters.
              </div>
            ) : (
              filteredOrders.map((o) => {
                const isSelected = selectedOrder?.id === o.id;
                const unread = Number(o.unread_admin_count || 0);
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => handleSelectOrder(o.id)}
                    className={`w-full text-left rounded-2xl p-4 border transition-all cursor-pointer space-y-2 ${
                      isSelected
                        ? 'bg-slate-900 border-amber-500/60 shadow-lg shadow-amber-500/10'
                        : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-extrabold text-amber-300">
                        {o.order_code}
                      </span>
                      <div className="flex items-center gap-2">
                        {unread > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-cyan-500 text-slate-950">
                            {unread} new
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${getSubscriptionOrderStatusBadge(
                            o.status
                          )}`}
                        >
                          {o.status}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">
                          {o.service_name_snapshot} — {o.plan_duration_snapshot}
                        </div>
                        <div className="text-xs text-slate-400 truncate">
                          {o.customer_name} • {o.contact_method}: {o.contact_info}
                        </div>
                      </div>
                      <div className="text-sm font-extrabold text-white flex-shrink-0">
                        {formatSubscriptionPrice(o.price_snapshot, o.currency)}
                      </div>
                    </div>

                    {o.last_message_preview && (
                      <div className="text-[11px] text-slate-400 truncate pt-1 border-t border-slate-800/80 flex items-center gap-1.5">
                        <MessageSquare className="w-3 h-3 text-cyan-400 flex-shrink-0" />
                        <span className="truncate">{o.last_message_preview}</span>
                      </div>
                    )}

                    <div className="text-[10px] text-slate-500">{formatDate(o.created_at)}</div>
                  </button>
                );
              })
            )}
          </div>

          {/* Order Inspector & Private Chat */}
          <div className="xl:col-span-7 space-y-4">
            {selectedOrder ? (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedOrderId('')}
                  className="xl:hidden inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Order List</span>
                </button>

                {/* Order Meta & Status Control */}
                <div className="rounded-2xl bg-slate-900/75 border border-slate-800 p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-amber-300">
                          {selectedOrder.order_code}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText(selectedOrder.order_code, 'Order ID')}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                          title="Copy Order ID"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="text-sm font-bold text-white mt-0.5">
                        {selectedOrder.service_name_snapshot} — {selectedOrder.plan_name_snapshot} (
                        {selectedOrder.plan_duration_snapshot})
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={selectedOrder.status}
                        disabled={updatingStatus}
                        onChange={(e) =>
                          handleStatusChange(e.target.value as SubscriptionOrderStatus)
                        }
                        className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-white focus:outline-none"
                      >
                        {SUBSCRIPTION_ORDER_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Customer Contact & Snapshot Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-3 border-t border-slate-800/80">
                    <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1">
                      <div className="text-[10px] uppercase text-slate-500 font-bold flex items-center gap-1">
                        <User className="w-3 h-3" />
                        <span>Customer</span>
                      </div>
                      <div className="font-bold text-white">{selectedOrder.customer_name}</div>
                      <div className="text-slate-400 truncate">
                        {selectedOrder.user_email || selectedOrder.user_id}
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1">
                      <div className="text-[10px] uppercase text-slate-500 font-bold">
                        Preferred Contact ({selectedOrder.contact_method})
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-cyan-300 truncate">
                          {selectedOrder.contact_info}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText(selectedOrder.contact_info, 'Contact')}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1">
                      <div className="text-[10px] uppercase text-slate-500 font-bold flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        <span>Price Snapshot & Date</span>
                      </div>
                      <div className="font-extrabold text-emerald-300">
                        {formatSubscriptionPrice(
                          selectedOrder.price_snapshot,
                          selectedOrder.currency
                        )}
                      </div>
                      <div className="text-slate-400">{formatDate(selectedOrder.created_at)}</div>
                    </div>
                  </div>

                  {/* Inspector Tabs */}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setInspectorTab('chat')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                        inspectorTab === 'chat'
                          ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white'
                          : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Private Order Chat</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setInspectorTab('notes')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                        inspectorTab === 'notes'
                          ? 'bg-gradient-to-r from-amber-600 to-orange-600 text-white'
                          : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                      }`}
                    >
                      <StickyNote className="w-3.5 h-3.5" />
                      <span>Admin-Only Internal Notes</span>
                    </button>
                  </div>
                </div>

                {inspectorTab === 'chat' ? (
                  <PrivateOrderChat
                    key={selectedOrder.id}
                    orderId={selectedOrder.id}
                    viewerRole="admin"
                    onOrderUpdated={handleOrderUpdated}
                  />
                ) : (
                  <div className="rounded-2xl bg-slate-900/75 border border-slate-800 p-5 space-y-4">
                    <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3.5 py-2.5">
                      Internal notes are strictly restricted to authorized admins and are never
                      exposed to customers.
                    </div>

                    <form onSubmit={handleAddNote} className="flex gap-2">
                      <input
                        type="text"
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="Add internal fulfillment note, supplier ref, etc..."
                        maxLength={2000}
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={savingNote || !noteDraft.trim()}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{savingNote ? 'Saving...' : 'Add Note'}</span>
                      </button>
                    </form>

                    {loadingNotes ? (
                      <div className="py-6 text-center text-xs text-slate-400">
                        Loading internal notes...
                      </div>
                    ) : notes.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500">
                        No internal notes yet for this order.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {notes.map((n) => (
                          <div
                            key={n.id}
                            className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 flex items-start justify-between gap-3"
                          >
                            <div className="space-y-1">
                              <p className="text-xs text-slate-200 whitespace-pre-wrap">
                                {n.note_text}
                              </p>
                              <div className="text-[10px] text-slate-500">
                                {n.admin_email || n.admin_id} • {formatDate(n.created_at)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteNote(n.id)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                              title="Delete note"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-12 text-center text-xs text-slate-400">
                Select an order from the list to inspect details, update status, or open Private
                Order Chat.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
