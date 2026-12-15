import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardList,
  Search,
  Filter,
  RotateCcw,
  Eye,
  X,
  AlertTriangle,
  Copy,
  Check,
  ExternalLink,
  Send,
  RefreshCw,
  Server,
  CheckCircle2,
  Sparkles,
  BellRing,
  CheckCheck,
} from 'lucide-react';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';
import { formatCurrency, formatDate, getOrderStatusBadge } from '../../lib/formatters';
import {
  dispatchOrderToProviderApi,
  executeAdminWalletAdjustment,
  fetchAllOrdersForAdmin,
  syncAllOrderStatusesWithProviderApi,
  syncOrderStatusWithProviderApi,
  updateAdminOrderStatus,
} from '../../lib/walletApi';
import {
  isProviderCompletedStatus,
  isProviderTerminalStatus,
} from '../../lib/orderEngine';
import {
  ADMIN_ORDERS_ALERT_EVENT,
  getUnseenOrderIds,
  markOrderIdsAsSeen,
  playNewOrderChime,
} from '../../lib/adminOrderAlerts';
import { useToast } from '../../components/admin/ToastProvider';
import { useAuth } from '../../context/AuthContext';
import type { AdminOrderDoc } from '../../types/admin';
import type { OrderStatus } from '../../types/dashboard';

const STATUS_OPTIONS: OrderStatus[] = [
  'Pending',
  'Processing',
  'Completed',
  'Cancelled',
  'Failed',
  'Refunded',
];

const CopyChipButton: React.FC<{
  value: string;
  label?: string;
  compact?: boolean;
}> = ({ value, label = 'Copy', compact = false }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Copy ${value}`}
      className={`inline-flex items-center gap-1 rounded-lg border transition-all cursor-pointer shrink-0 ${
        copied
          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
          : 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300 hover:text-white'
      } ${compact ? 'px-2 py-1 text-[10px] font-semibold' : 'px-2.5 py-1.5 text-xs font-semibold'}`}
    >
      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
      <span>{copied ? 'Copied' : label}</span>
    </button>
  );
};

function getProviderStatusBadgeClass(providerStatus?: string): string {
  const normalized = String(providerStatus || '').trim().toLowerCase();
  if (normalized === 'completed' || normalized === 'complete') {
    return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
  }
  if (normalized === 'partial') {
    return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  }
  if (
    normalized === 'canceled' ||
    normalized === 'cancelled' ||
    normalized === 'fail' ||
    normalized === 'failed' ||
    normalized === 'error'
  ) {
    return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  }
  return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';
}

export const OrderManagementPage: React.FC = () => {
  const [orders, setOrders] = useState<AdminOrderDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [readyOnlyFilter, setReadyOnlyFilter] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<AdminOrderDoc | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [processingRefund, setProcessingRefund] = useState(false);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [syncingStatusId, setSyncingStatusId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [unseenOrderIds, setUnseenOrderIds] = useState<string[]>([]);

  const syncingAllRef = useRef(false);
  const knownOrderIdsRef = useRef<Set<string> | null>(null);
  const pollOrdersInFlightRef = useRef(false);
  const ordersRef = useRef<AdminOrderDoc[]>(orders);
  ordersRef.current = orders;
  const { user } = useAuth();
  const { showToast } = useToast();

  const recomputeUnseen = useCallback((list: AdminOrderDoc[]) => {
    setUnseenOrderIds(getUnseenOrderIds(list));
  }, []);

  const handleMarkOrderSeen = useCallback((orderIds: string[]) => {
    markOrderIdsAsSeen(orderIds);
    setUnseenOrderIds(getUnseenOrderIds(ordersRef.current));
  }, []);

  const patchLocalOrder = useCallback((orderId: string, patch: Partial<AdminOrderDoc>) => {
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, ...patch } : o)));
    setSelectedOrder((prev) => (prev && prev.id === orderId ? { ...prev, ...patch } : prev));
  }, []);

  const runSyncAllApiStatuses = useCallback(
    async (silent = false, force = false) => {
      if (syncingAllRef.current) return;
      syncingAllRef.current = true;
      setSyncingAll(true);
      try {
        const res = await syncAllOrderStatusesWithProviderApi({ force });
        if (!res.success) {
          if (!silent) {
            showToast('error', res.error || 'Failed to sync active API order statuses.');
          }
          return;
        }

        if (Array.isArray(res.updates) && res.updates.length > 0) {
          const updateMap = new Map(res.updates.map((u) => [u.orderId, u]));
          setOrders((prev) =>
            prev.map((o) => {
              const u = updateMap.get(o.id);
              if (!u) return o;
              return {
                ...o,
                providerStatus: u.providerStatus,
                providerCompletedAt: u.providerCompletedAt ?? o.providerCompletedAt,
                startCount: u.startCount ?? o.startCount,
                remains: u.remains ?? o.remains,
                lastCheckedAt: u.lastCheckedAt,
                providerError: undefined,
              };
            })
          );
          setSelectedOrder((prev) => {
            if (!prev) return prev;
            const u = updateMap.get(prev.id);
            if (!u) return prev;
            return {
              ...prev,
              providerStatus: u.providerStatus,
              providerCompletedAt: u.providerCompletedAt ?? prev.providerCompletedAt,
              startCount: u.startCount ?? prev.startCount,
              remains: u.remains ?? prev.remains,
              lastCheckedAt: u.lastCheckedAt,
              providerError: undefined,
            };
          });
        }

        if (res.completedOnProviderCount > 0) {
          showToast(
            'success',
            `${res.completedOnProviderCount} order(s) completed on API! You can now mark them Completed.`
          );
        } else if (!silent) {
          showToast(
            'info',
            res.checkedCount > 0
              ? `Synced ${res.checkedCount} active API order(s). No new completions yet.`
              : 'All dispatched API orders are already up to date.'
          );
        }
      } catch (err: any) {
        if (!silent) {
          showToast('error', err?.message || 'Unable to sync API order statuses.');
        }
      } finally {
        syncingAllRef.current = false;
        setSyncingAll(false);
      }
    },
    [showToast]
  );

  const fetchOrders = useCallback(
    async (triggerAutoSync = true) => {
      setLoading(true);
      try {
        const list = await fetchAllOrdersForAdmin();
        if (knownOrderIdsRef.current === null) {
          knownOrderIdsRef.current = new Set(list.map((o) => o.id));
        } else {
          for (const o of list) {
            knownOrderIdsRef.current.add(o.id);
          }
        }
        setOrders(list);
        recomputeUnseen(list);
        if (triggerAutoSync) {
          const hasPendingApiOrders = list.some(
            (o) =>
              o.providerOrderId &&
              o.status !== 'Completed' &&
              o.status !== 'Cancelled' &&
              o.status !== 'Failed' &&
              o.status !== 'Refunded' &&
              !isProviderTerminalStatus(o.providerStatus)
          );
          if (hasPendingApiOrders) {
            void runSyncAllApiStatuses(true, false);
          }
        }
      } catch (err: any) {
        showToast('error', 'Failed to fetch orders: ' + (err?.message || 'Unknown error'));
      } finally {
        setLoading(false);
      }
    },
    [recomputeUnseen, runSyncAllApiStatuses, showToast]
  );

  useEffect(() => {
    void fetchOrders(true);
  }, [fetchOrders]);

  // Listen for seen-state changes triggered elsewhere in Admin Panel
  useEffect(() => {
    const syncListener = () => {
      setUnseenOrderIds(getUnseenOrderIds(ordersRef.current));
    };
    window.addEventListener(ADMIN_ORDERS_ALERT_EVENT, syncListener);
    return () => window.removeEventListener(ADMIN_ORDERS_ALERT_EVENT, syncListener);
  }, []);

  // Poll every 10s for brand-new incoming customer orders and raise live notification
  useEffect(() => {
    let cancelled = false;
    const checkIncomingOrders = async () => {
      if (pollOrdersInFlightRef.current || cancelled) return;
      pollOrdersInFlightRef.current = true;
      try {
        const list = await fetchAllOrdersForAdmin();
        if (cancelled) return;
        if (knownOrderIdsRef.current === null) {
          knownOrderIdsRef.current = new Set(list.map((o) => o.id));
        } else {
          const brandNew = list.filter((o) => !knownOrderIdsRef.current!.has(o.id));
          if (brandNew.length > 0) {
            for (const o of brandNew) {
              knownOrderIdsRef.current!.add(o.id);
            }
            const newest = brandNew[0];
            playNewOrderChime();
            showToast(
              'success',
              brandNew.length === 1
                ? `🔔 Naya Order Aaya! ${newest.orderId || newest.id} • ${newest.serviceName} (${formatCurrency(newest.totalAmount)})`
                : `🔔 ${brandNew.length} Naye Orders Aaye! Latest: ${newest.serviceName}`
            );
          }
        }
        setOrders(list);
        recomputeUnseen(list);
      } catch {
        // ignore silent background poll errors
      } finally {
        pollOrdersInFlightRef.current = false;
      }
    };

    const timer = window.setInterval(() => {
      void checkIncomingOrders();
    }, 10000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [recomputeUnseen, showToast]);

  const hasInProgressApiOrders = useMemo(
    () =>
      orders.some(
        (o) =>
          o.providerOrderId &&
          o.status !== 'Completed' &&
          o.status !== 'Cancelled' &&
          o.status !== 'Failed' &&
          o.status !== 'Refunded' &&
          !isProviderTerminalStatus(o.providerStatus)
      ),
    [orders]
  );

  // Auto-poll upstream API every 25s while active dispatched orders are in progress
  useEffect(() => {
    if (!hasInProgressApiOrders) return;

    const timer = window.setInterval(() => {
      void runSyncAllApiStatuses(true, false);
    }, 25000);

    return () => window.clearInterval(timer);
  }, [hasInProgressApiOrders, runSyncAllApiStatuses]);

  const handleDispatchToApi = async (order: AdminOrderDoc) => {
    setDispatchingId(order.id);
    try {
      const res = await dispatchOrderToProviderApi(order.id);
      if (!res.success) {
        throw new Error(res.error || 'Upstream API rejected the order.');
      }
      const nextStatus: OrderStatus = res.status || 'Processing';
      patchLocalOrder(order.id, {
        status: nextStatus,
        providerOrderId: res.providerOrderId,
        providerKey: res.providerKey,
        providerName: res.providerName,
        providerStatus: res.providerStatus || 'In progress',
        providerError: undefined,
      });
      showToast(
        'success',
        `Approved & sent to ${res.providerName || 'API'}! Provider Order #${res.providerOrderId}`
      );
    } catch (err: any) {
      const errMsg = err?.message || 'API dispatch failed.';
      patchLocalOrder(order.id, { providerError: errMsg });
      showToast('error', errMsg);
    } finally {
      setDispatchingId(null);
    }
  };

  const handleSyncProviderStatus = async (order: AdminOrderDoc) => {
    setSyncingStatusId(order.id);
    try {
      const res = await syncOrderStatusWithProviderApi(order.id);
      if (!res.success) {
        throw new Error(res.error || 'Unable to fetch upstream order status.');
      }
      patchLocalOrder(order.id, {
        status: res.status || order.status,
        providerStatus: res.providerStatus || order.providerStatus,
        providerCompletedAt: res.providerCompletedAt || order.providerCompletedAt,
        startCount: res.startCount,
        remains: res.remains,
        lastCheckedAt: res.lastCheckedAt,
        providerError: undefined,
      });
      if (res.providerCompleted && order.status !== 'Completed') {
        showToast(
          'success',
          `API Order #${order.providerOrderId} is Completed! Click "Mark Order Completed" when ready.`
        );
      } else {
        showToast(
          'success',
          `Synced API status: ${res.providerStatus || res.status} (Remains: ${res.remains ?? '—'})`
        );
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to sync status from API.');
    } finally {
      setSyncingStatusId(null);
    }
  };

  const handleUpdateStatus = async (orderId: string, newStatus: OrderStatus) => {
    setUpdatingStatus(true);
    if (newStatus === 'Completed') {
      setCompletingId(orderId);
    }
    try {
      await updateAdminOrderStatus(orderId, newStatus);
      patchLocalOrder(orderId, { status: newStatus });
      showToast('success', `Order #${orderId} status updated to "${newStatus}".`);
    } catch (err: any) {
      showToast('error', 'Status update failed: ' + (err?.message || 'Unknown error'));
    } finally {
      setUpdatingStatus(false);
      setCompletingId(null);
    }
  };

  const handleRefundOrder = async (order: AdminOrderDoc) => {
    if (order.status === 'Refunded') {
      showToast('warning', 'Order is already refunded.');
      return;
    }
    if (
      !confirm(
        `Are you sure you want to refund ${formatCurrency(
          order.totalAmount,
          'INR'
        )} for order #${order.orderId || order.id} to user wallet?`
      )
    ) {
      return;
    }

    setProcessingRefund(true);
    try {
      await executeAdminWalletAdjustment({
        userId: order.userId,
        adjustType: 'credit',
        amount: order.totalAmount,
        reason: `Order Refund #${order.orderId || order.id}`,
        adminEmail: user?.email || 'admin',
      });
      await updateAdminOrderStatus(order.id, 'Refunded');
      patchLocalOrder(order.id, { status: 'Refunded' });
      showToast('success', `Refund of ${formatCurrency(order.totalAmount, 'INR')} processed successfully.`);
    } catch (err: any) {
      showToast('error', 'Refund transaction failed: ' + (err?.message || 'Unknown error'));
    } finally {
      setProcessingRefund(false);
    }
  };

  const unseenOrderIdsSet = useMemo(() => new Set(unseenOrderIds), [unseenOrderIds]);
  const unseenOrders = useMemo(
    () => orders.filter((o) => unseenOrderIdsSet.has(o.id)),
    [orders, unseenOrderIdsSet]
  );

  const readyToCompleteOrders = orders.filter(
    (o) =>
      Boolean(o.providerOrderId) &&
      isProviderCompletedStatus(o.providerStatus) &&
      o.status !== 'Completed' &&
      o.status !== 'Cancelled' &&
      o.status !== 'Failed' &&
      o.status !== 'Refunded'
  );

  const filtered = orders.filter((o) => {
    const term = search.toLowerCase();
    const matchesSearch =
      (o.orderId || o.id).toLowerCase().includes(term) ||
      o.userId.toLowerCase().includes(term) ||
      (o.userEmail || '').toLowerCase().includes(term) ||
      o.serviceName.toLowerCase().includes(term) ||
      (o.target || '').toLowerCase().includes(term) ||
      (o.providerOrderId || '').toLowerCase().includes(term);
    const matchesStatus = statusFilter === 'All' || o.status === statusFilter;
    const isReadyToComplete =
      Boolean(o.providerOrderId) &&
      isProviderCompletedStatus(o.providerStatus) &&
      o.status !== 'Completed' &&
      o.status !== 'Cancelled' &&
      o.status !== 'Failed' &&
      o.status !== 'Refunded';
    const matchesReady = !readyOnlyFilter || isReadyToComplete;
    return matchesSearch && matchesStatus && matchesReady;
  });

  const getOrderServerInfo = (o: AdminOrderDoc) => {
    const isS3 = o.serviceId?.startsWith('smmvault-') || o.markupPercent === 45;
    const isS2 = !isS3 && (o.serviceId?.startsWith('primesmm-') || o.markupPercent === 30);
    const isApi =
      isS3 || isS2 || o.serviceId?.startsWith('notpanel-') || o.serviceId?.startsWith('np_');
    const mult = isS3 ? 1.45 : isS2 ? 1.3 : 1.25;
    const pCost =
      typeof o.providerCost === 'number' && o.providerCost > 0
        ? o.providerCost
        : Math.round(((o.totalAmount || 0) / mult) * 100) / 100;
    const profit =
      typeof o.expectedProfit === 'number'
        ? o.expectedProfit
        : Math.round((o.totalAmount - pCost) * 100) / 100;
    return {
      isS3,
      isS2,
      isApi,
      serverLabel: isS3
        ? 'Server 3 (SMMVault)'
        : isS2
        ? 'Server 2 (PrimeSMM)'
        : isApi
        ? 'Server 1 (NotPanel)'
        : 'Manual Service',
      extId: isS3
        ? o.serviceId.replace(/^smmvault-/, '')
        : isS2
        ? o.serviceId.replace(/^primesmm-/, '')
        : o.serviceId.replace(/^(notpanel-|np_)/, ''),
      markup: isS3 ? 45 : isS2 ? 30 : 25,
      pCost,
      profit,
    };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Order Management</h1>
          <p className="text-sm text-slate-400">
            Inspect full order details, copy targets/IDs, send to Server 1/2/3 API, and manually mark Completed once API finishes
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => void runSyncAllApiStatuses(false, true)}
            disabled={syncingAll || loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-semibold text-cyan-200 transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
            <span>{syncingAll ? 'Syncing API...' : 'Sync API Statuses'}</span>
          </button>
          <button
            onClick={() => void fetchOrders(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-amber-500/40 text-xs font-semibold text-slate-200 transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Orders</span>
          </button>
        </div>
      </div>

      {/* Live Incoming New-Order Notification Alert Banner */}
      {unseenOrders.length > 0 && (
        <div className="rounded-2xl p-[1.5px] bg-gradient-to-r from-emerald-400/70 via-cyan-400/70 to-indigo-500/70 shadow-lg shadow-emerald-500/15">
          <div className="rounded-[14.5px] bg-gradient-to-r from-slate-900 via-[#0c1a2e] to-slate-900 px-4 py-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center text-slate-950 shadow-md shrink-0">
                  <BellRing className="w-4 h-4 animate-bounce" />
                </div>
                <div>
                  <div className="text-xs sm:text-sm font-extrabold text-emerald-300 flex items-center gap-2">
                    <span>
                      {unseenOrders.length} Naya Order Aaya Hai!
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] text-emerald-200 uppercase tracking-wider">
                      New Alert
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    New customer order(s) waiting for your review or API dispatch.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleMarkOrderSeen(unseenOrderIds)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 transition-colors cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Mark Alerts Read</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {unseenOrders.slice(0, 3).map((ord) => (
                <div
                  key={ord.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950/75 border border-emerald-500/25"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-white">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                      <span className="truncate">{ord.orderId || ord.id}</span>
                      <span className="text-amber-300">{formatCurrency(ord.totalAmount, 'INR')}</span>
                    </div>
                    <div className="text-[11px] text-slate-300 truncate">{ord.serviceName}</div>
                    <div className="text-[10px] text-slate-500 truncate">
                      {ord.userEmail || ord.userId.slice(0, 14)} • Qty {ord.quantity.toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOrder(ord);
                      handleMarkOrderSeen([ord.id]);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 text-[11px] font-extrabold hover:brightness-110 transition-all cursor-pointer shrink-0"
                  >
                    Inspect
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Ready-to-Complete API Banner */}
      {readyToCompleteOrders.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-emerald-500/12 border border-emerald-500/35">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-emerald-200">
            <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              <strong className="text-emerald-300">
                {readyToCompleteOrders.length} order{readyToCompleteOrders.length > 1 ? 's' : ''}
              </strong>{' '}
              completed on upstream API — ready for you to manually mark Completed.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setReadyOnlyFilter((v) => !v)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
              readyOnlyFilter
                ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border-emerald-500/40'
            }`}
          >
            {readyOnlyFilter ? 'Showing Ready Orders (Show All)' : 'Show Ready Orders'}
          </button>
        </div>
      )}

      {/* Filters and search */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Order ID, Provider Order ID, Email, User UID, Target link, or Service..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
          />
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={statusFilter}
            onChange={(e: any) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-300 focus:outline-none"
          >
            <option value="All">All Statuses</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Orders Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5">Order ID</th>
                <th className="px-5 py-3.5">User</th>
                <th className="px-5 py-3.5">Service &amp; Target</th>
                <th className="px-5 py-3.5">Quantity</th>
                <th className="px-5 py-3.5">Selling Price</th>
                <th className="px-5 py-3.5">Provider Cost</th>
                <th className="px-5 py-3.5">Profit</th>
                <th className="px-5 py-3.5">Status / API</th>
                <th className="px-5 py-3.5">Date</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={10} className="px-5 py-10 text-center text-slate-500">
                    Loading orders...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-5 py-10 text-center text-slate-500">
                    No orders match your filter criteria.
                  </td>
                </tr>
              ) : (
                filtered.map((o) => {
                  const info = getOrderServerInfo(o);
                  const apiCompleted = isProviderCompletedStatus(o.providerStatus);
                  const readyToMarkComplete =
                    Boolean(o.providerOrderId) &&
                    apiCompleted &&
                    o.status !== 'Completed' &&
                    o.status !== 'Cancelled' &&
                    o.status !== 'Failed' &&
                    o.status !== 'Refunded';

                  const isUnseen = unseenOrderIdsSet.has(o.id);

                  return (
                    <tr
                      key={o.id}
                      className={`transition-colors ${
                        isUnseen
                          ? 'bg-emerald-500/[0.11] hover:bg-emerald-500/[0.16] ring-1 ring-inset ring-emerald-400/35'
                          : readyToMarkComplete
                          ? 'bg-emerald-500/[0.05] hover:bg-emerald-500/[0.09]'
                          : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="px-5 py-3.5 font-mono text-xs font-bold text-white whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{o.orderId || o.id}</span>
                          {isUnseen && (
                            <span className="px-1.5 py-0.5 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 text-[9px] font-extrabold uppercase tracking-wider animate-pulse">
                              NEW
                            </span>
                          )}
                        </div>
                        <span
                          className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            info.isS3
                              ? 'bg-fuchsia-500/15 text-fuchsia-300 border border-fuchsia-500/30'
                              : info.isS2
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                          }`}
                        >
                          {info.isS3 ? 'Server 3' : info.isS2 ? 'Server 2' : 'Server 1'} #{info.extId}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-xs">
                        {o.userEmail ? (
                          <div className="text-slate-200 font-medium truncate max-w-[160px]">{o.userEmail}</div>
                        ) : null}
                        <div className="font-mono text-[11px] text-slate-400">
                          {o.userId.slice(0, 12)}...
                        </div>
                      </td>
                      <td className="px-5 py-3.5 max-w-[240px]">
                        <div className="font-semibold text-white truncate">{o.serviceName}</div>
                        <div className="text-[11px] text-cyan-400 truncate font-mono">{o.target}</div>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-200">
                        {o.quantity.toLocaleString()}
                      </td>
                      <td className="px-5 py-3.5 font-bold text-amber-400 font-mono">
                        {formatCurrency(o.totalAmount, 'INR')}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-rose-300">
                        {formatCurrency(info.pCost, 'INR')}
                      </td>
                      <td className="px-5 py-3.5 font-mono font-semibold text-emerald-400 text-xs">
                        +{formatCurrency(info.profit, 'INR')}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${getOrderStatusBadge(o.status)}`}>
                          {o.status}
                        </span>
                        {o.providerOrderId && (
                          <div className="mt-1.5 space-y-1">
                            <div className="text-[10px] font-mono text-slate-400">
                              API #{o.providerOrderId}
                            </div>
                            <div>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${getProviderStatusBadgeClass(
                                  o.providerStatus || 'In progress'
                                )}`}
                              >
                                {apiCompleted && <CheckCircle2 className="w-2.5 h-2.5" />}
                                <span>
                                  API: {o.providerStatus || 'In progress'}
                                  {readyToMarkComplete ? ' • Ready' : ''}
                                </span>
                              </span>
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-400 whitespace-nowrap">
                        {formatDate(o.createdAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {readyToMarkComplete && (
                            <button
                              onClick={() => handleUpdateStatus(o.id, 'Completed')}
                              disabled={completingId === o.id || updatingStatus}
                              title="API order is completed — click to mark order Completed for customer"
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shadow-sm shadow-emerald-500/20 transition-all cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              {completingId === o.id ? (
                                <SquareMorphLoader className="w-3.5 h-3.5" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              <span>Mark Completed</span>
                            </button>
                          )}
                          {info.isApi && !o.providerOrderId && o.status === 'Pending' && (
                            <button
                              onClick={() => handleDispatchToApi(o)}
                              disabled={dispatchingId === o.id}
                              title="Approve & send directly to upstream API"
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-xs font-semibold text-emerald-300 transition-all cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              {dispatchingId === o.id ? (
                                <SquareMorphLoader className="w-3.5 h-3.5" />
                              ) : (
                                <Send className="w-3.5 h-3.5" />
                              )}
                              <span>Send API</span>
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setSelectedOrder(o);
                              if (isUnseen) {
                                handleMarkOrderSeen([o.id]);
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-300 transition-all cursor-pointer inline-flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Manage</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Full Order Details & API Dispatch Modal */}
      {selectedOrder && (() => {
        const info = getOrderServerInfo(selectedOrder);
        const orderIdText = selectedOrder.orderId || selectedOrder.id;
        const isUrl = /^https?:\/\//i.test(selectedOrder.target || '');
        const fullCopySummary = [
          `Order ID: ${orderIdText}`,
          `Server: ${info.serverLabel}`,
          `Service: ${selectedOrder.serviceName} (${selectedOrder.serviceId})`,
          `Target / Link: ${selectedOrder.target}`,
          `Quantity: ${selectedOrder.quantity}`,
          `Selling Price: ${formatCurrency(selectedOrder.totalAmount, 'INR')}`,
          `Provider Cost: ${formatCurrency(info.pCost, 'INR')}`,
          `Expected Profit (+${info.markup}%): +${formatCurrency(info.profit, 'INR')}`,
          `Status: ${selectedOrder.status}`,
          selectedOrder.providerOrderId ? `API Order ID: ${selectedOrder.providerOrderId}` : null,
          selectedOrder.userEmail ? `User Email: ${selectedOrder.userEmail}` : null,
          `User UID: ${selectedOrder.userId}`,
          `Created: ${formatDate(selectedOrder.createdAt)}`,
        ]
          .filter(Boolean)
          .join('\n');

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-2xl p-6 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto">
              {/* Modal Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-800">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <ClipboardList className="w-5 h-5 text-amber-400 shrink-0" />
                    <h2 className="text-base sm:text-lg font-bold text-white break-all">
                      Order #{orderIdText}
                    </h2>
                    <CopyChipButton value={orderIdText} label="Copy ID" compact />
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${getOrderStatusBadge(
                        selectedOrder.status
                      )}`}
                    >
                      {selectedOrder.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    {selectedOrder.userEmail && (
                      <span className="text-slate-200 font-medium break-all">
                        {selectedOrder.userEmail}
                      </span>
                    )}
                    <span className="font-mono break-all">UID: {selectedOrder.userId}</span>
                    <CopyChipButton value={selectedOrder.userId} label="Copy UID" compact />
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Placed: {formatDate(selectedOrder.createdAt)}
                    {selectedOrder.updatedAt ? ` • Updated: ${formatDate(selectedOrder.updatedAt)}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <CopyChipButton value={fullCopySummary} label="Copy All" />
                  <button
                    onClick={() => setSelectedOrder(null)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Full Service & Target Cards (Zero Truncation + Copyable) */}
              <div className="space-y-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                        Service
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          info.isS2
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                            : 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300'
                        }`}
                      >
                        <Server className="w-3 h-3" />
                        {info.serverLabel}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono text-[10px] text-slate-300">
                        ID: {selectedOrder.serviceId}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-400">
                        {selectedOrder.category}
                      </span>
                    </div>
                    <CopyChipButton
                      value={`${selectedOrder.serviceName} (${selectedOrder.serviceId})`}
                      label="Copy"
                      compact
                    />
                  </div>
                  <div className="font-semibold text-white text-sm leading-relaxed break-words select-all">
                    {selectedOrder.serviceName}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                      Target / Link / Details
                    </span>
                    <div className="flex items-center gap-1.5">
                      {isUrl && (
                        <a
                          href={selectedOrder.target}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/25 text-[10px] font-semibold transition-all"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Open</span>
                        </a>
                      )}
                      <CopyChipButton value={selectedOrder.target} label="Copy Link" compact />
                    </div>
                  </div>
                  <div className="font-mono text-cyan-300 text-xs sm:text-sm break-all leading-relaxed select-all bg-slate-900/80 p-2.5 rounded-lg border border-slate-800/80">
                    {selectedOrder.target}
                  </div>
                </div>
              </div>

              {/* Quantity & Financial Breakdown */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">Quantity</span>
                    <CopyChipButton value={String(selectedOrder.quantity)} label="Copy" compact />
                  </div>
                  <div className="font-bold text-white text-sm font-mono">
                    {selectedOrder.quantity.toLocaleString()}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <div className="text-slate-400">Selling Price</div>
                  <div className="font-bold text-amber-400 text-sm font-mono">
                    {formatCurrency(selectedOrder.totalAmount, 'INR')}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <div className="text-slate-400">Provider Cost</div>
                  <div className="font-bold text-rose-300 text-sm font-mono">
                    {formatCurrency(info.pCost, 'INR')}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <div className="text-slate-400">Profit (+{info.markup}%)</div>
                  <div className="font-bold text-emerald-400 text-sm font-mono">
                    +{formatCurrency(info.profit, 'INR')}
                  </div>
                </div>
              </div>

              {/* Automated Upstream API Approval & Live Status Sync */}
              {info.isApi && (
                <div className="p-4 rounded-xl bg-gradient-to-br from-emerald-500/10 via-slate-950 to-cyan-500/10 border border-emerald-500/30 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Send className="w-4 h-4 text-emerald-400" />
                      <span className="text-xs font-bold text-white">
                        Automated API Dispatch ({info.serverLabel})
                      </span>
                    </div>
                    {selectedOrder.providerOrderId ? (
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-mono font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          API Order #{selectedOrder.providerOrderId}
                        </span>
                        <CopyChipButton
                          value={selectedOrder.providerOrderId}
                          label="Copy"
                          compact
                        />
                      </div>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-semibold">
                        Awaiting API Dispatch
                      </span>
                    )}
                  </div>

                  {selectedOrder.providerError && (
                    <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-[11px] text-rose-200 break-words">
                      <strong className="text-rose-300">Last API Response:</strong>{' '}
                      {selectedOrder.providerError}
                    </div>
                  )}

                  {selectedOrder.providerOrderId ? (
                    <div className="space-y-3">
                      {isProviderCompletedStatus(selectedOrder.providerStatus) &&
                        selectedOrder.status !== 'Completed' && (
                          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                                <span>API Order #{selectedOrder.providerOrderId} is Completed!</span>
                              </div>
                              <p className="text-[11px] text-emerald-100/80">
                                Customer status is still &quot;{selectedOrder.status}&quot;. Click to manually show it Completed.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(selectedOrder.id, 'Completed')}
                              disabled={updatingStatus || completingId === selectedOrder.id}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shadow-lg shadow-emerald-500/20 transition-all cursor-pointer disabled:opacity-50 shrink-0"
                            >
                              {completingId === selectedOrder.id ? (
                                <SquareMorphLoader className="w-3.5 h-3.5" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              <span>Mark Order Completed</span>
                            </button>
                          </div>
                        )}
                      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-300">
                          <span className="inline-flex items-center gap-1.5">
                            <span>API Status:</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${getProviderStatusBadgeClass(
                                selectedOrder.providerStatus || 'In progress'
                              )}`}
                            >
                              {selectedOrder.providerStatus || 'In progress'}
                            </span>
                          </span>
                          {selectedOrder.startCount !== undefined && (
                            <span>Start: {selectedOrder.startCount}</span>
                          )}
                          {selectedOrder.remains !== undefined && (
                            <span>Remains: {selectedOrder.remains}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSyncProviderStatus(selectedOrder)}
                          disabled={syncingStatusId === selectedOrder.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              syncingStatusId === selectedOrder.id ? 'animate-spin' : ''
                            }`}
                          />
                          <span>Sync Live Status from API</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-[11px] text-slate-300">
                        Click Approve &amp; Send to submit this order directly to {info.serverLabel} via API and mark it Processing automatically.
                      </p>
                      <button
                        type="button"
                        onClick={() => handleDispatchToApi(selectedOrder)}
                        disabled={dispatchingId === selectedOrder.id}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 text-xs font-extrabold shadow-lg shadow-emerald-500/20 transition-all cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        {dispatchingId === selectedOrder.id ? (
                          <SquareMorphLoader className="w-3.5 h-3.5" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {dispatchingId === selectedOrder.id
                            ? 'Sending to API...'
                            : 'Approve & Send to API Now'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Provider Verification Info */}
              {(selectedOrder.providerRateUSD || selectedOrder.exchangeRate) && (
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-[11px] font-mono text-slate-400 flex items-center justify-between flex-wrap gap-2">
                  <span>
                    {info.isS3
                      ? 'SMMVault Rate (INR)'
                      : info.isS2
                      ? 'PrimeSMM Rate (INR)'
                      : 'NotPanel Rate (USD)'}:{' '}
                    {selectedOrder.providerRateUSD
                      ? `$${selectedOrder.providerRateUSD.toFixed(3)} / 1K`
                      : 'INR Native'}
                  </span>
                  <span>Locked USD-INR: ₹{selectedOrder.exchangeRate?.toFixed(2) || '—'}</span>
                  <span className="text-emerald-400 font-semibold">
                    Markup: {info.markup}% Verified
                  </span>
                </div>
              )}

              {/* Manual status override */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300">
                  Manual Fulfillment Status Override
                </label>
                <div className="flex flex-wrap gap-2">
                  {STATUS_OPTIONS.map((st) => (
                    <button
                      key={st}
                      onClick={() => handleUpdateStatus(selectedOrder.id, st)}
                      disabled={updatingStatus || selectedOrder.status === st}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        selectedOrder.status === st
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Refund Action Card */}
              <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 space-y-2">
                <div className="flex items-center gap-2 text-rose-300 font-bold text-xs">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Financial Refund Action</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Executing a refund will credit {formatCurrency(selectedOrder.totalAmount, 'INR')} directly back to the customer&apos;s wallet balance through an atomic ledger transaction.
                </p>
                <button
                  onClick={() => handleRefundOrder(selectedOrder)}
                  disabled={processingRefund || selectedOrder.status === 'Refunded'}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold transition-all cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{processingRefund ? 'Processing...' : 'Process Order Refund'}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
