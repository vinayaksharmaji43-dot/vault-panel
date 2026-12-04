import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Wallet,
  ShoppingBag,
  Clock,
  CheckCircle2,
  PlusCircle,
  Layers,
  ClipboardList,
  ArrowUpRight,
  Sparkles,
  AlertCircle,
  TrendingUp,
  ArrowDownLeft,
  ArrowUpRight as ArrowOut,
  Megaphone,
  Activity,
  Plus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate, getOrderStatusBadge } from '../../lib/formatters';
import { fetchUserWalletAndTransactions } from '../../lib/walletApi';
import { fetchActiveAnnouncements } from '../../lib/announcementApi';
import { CardsSkeleton, TableSkeleton } from '../../components/dashboard/LoadingSkeleton';
import type { OrderDoc, TransactionDoc } from '../../types/dashboard';
import type { SiteAnnouncement } from '../../lib/announcementEngine';

function useAnimatedNumber(target: number, durationMs = 650): number {
  const [displayValue, setDisplayValue] = useState(target);
  const previousRef = useRef(target);

  useEffect(() => {
    const startVal = previousRef.current;
    if (Math.abs(target - startVal) < 0.001) {
      setDisplayValue(target);
      previousRef.current = target;
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Ease out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = startVal + (target - startVal) * eased;
      setDisplayValue(next);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        previousRef.current = target;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return displayValue;
}

export const OverviewPage: React.FC = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [walletBalance, setWalletBalance] = useState(0);
  const [totalSpent, setTotalSpent] = useState(0);
  const [currency, setCurrency] = useState('INR');
  const [orders, setOrders] = useState<OrderDoc[]>([]);
  const [transactions, setTransactions] = useState<TransactionDoc[]>([]);
  const [announcements, setAnnouncements] = useState<SiteAnnouncement[]>([]);

  const loadDashboardStats = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const [walletData, annData] = await Promise.all([
        fetchUserWalletAndTransactions(user.uid),
        fetchActiveAnnouncements({ userId: user.uid }).catch(() => ({
          announcements: [] as SiteAnnouncement[],
          dismissedMap: {},
        })),
      ]);
      setWalletBalance(Number(walletData.wallet.availableBalance || 0));
      setTotalSpent(Number(walletData.wallet.totalSpending || 0));
      setCurrency(walletData.wallet.currency || 'INR');
      setOrders(walletData.orders);
      setTransactions(walletData.transactions);
      setAnnouncements(annData.announcements || []);
    } catch (err) {
      setError((err as Error)?.message || 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    setLoading(true);
    void loadDashboardStats();

    const handleWalletSync = () => {
      void loadDashboardStats();
    };
    window.addEventListener('vault:wallet-updated', handleWalletSync);
    window.addEventListener('vault:announcements-updated', handleWalletSync);
    window.addEventListener('focus', handleWalletSync);
    return () => {
      window.removeEventListener('vault:wallet-updated', handleWalletSync);
      window.removeEventListener('vault:announcements-updated', handleWalletSync);
      window.removeEventListener('focus', handleWalletSync);
    };
  }, [loadDashboardStats]);

  const totalOrders = orders.length;
  const pendingOrders = orders.filter(
    (o) => o.status === 'Pending' || o.status === 'Processing'
  ).length;
  const completedOrders = orders.filter((o) => o.status === 'Completed').length;

  const animWalletBalance = useAnimatedNumber(walletBalance);
  const animTotalSpent = useAnimatedNumber(totalSpent);
  const animTotalOrders = Math.round(useAnimatedNumber(totalOrders));
  const animCompleted = Math.round(useAnimatedNumber(completedOrders));
  const animPending = Math.round(useAnimatedNumber(pendingOrders));

  const liveActivityFeed = useMemo(() => {
    type ActivityItem = {
      id: string;
      kind: 'order' | 'transaction' | 'announcement';
      title: string;
      subtitle: string;
      date?: unknown;
      sortMs: number;
      statusBadge?: string;
    };

    const toMs = (v: unknown): number => {
      if (!v) return 0;
      if (typeof v === 'string') return Date.parse(v) || 0;
      if (typeof (v as { toDate?: () => Date })?.toDate === 'function') {
        return (v as { toDate: () => Date }).toDate().getTime();
      }
      return 0;
    };

    const list: ActivityItem[] = [];

    for (const o of orders.slice(0, 5)) {
      list.push({
        id: `act-ord-${o.id}`,
        kind: 'order',
        title: `Order #${o.orderId} • ${o.serviceName}`,
        subtitle: `${o.quantity.toLocaleString()} qty • ${formatCurrency(o.totalAmount, currency)}`,
        date: o.updatedAt || o.createdAt,
        sortMs: toMs(o.updatedAt || o.createdAt),
        statusBadge: o.status,
      });
    }

    for (const tx of transactions.slice(0, 5)) {
      list.push({
        id: `act-tx-${tx.id}`,
        kind: 'transaction',
        title: `${tx.type} • ${formatCurrency(tx.amount, currency)}`,
        subtitle: tx.description || `Transaction #${tx.transactionId}`,
        date: tx.createdAt,
        sortMs: toMs(tx.createdAt),
        statusBadge: tx.status,
      });
    }

    for (const ann of announcements.slice(0, 2)) {
      list.push({
        id: `act-ann-${ann.id}`,
        kind: 'announcement',
        title: ann.title,
        subtitle: ann.message,
        date: ann.startsAt || ann.createdAt,
        sortMs: toMs(ann.updatedAt || ann.createdAt),
        statusBadge: ann.badge !== 'NONE' ? ann.badge : 'Notice',
      });
    }

    return list.sort((a, b) => b.sortMs - a.sortMs).slice(0, 7);
  }, [orders, transactions, announcements, currency]);

  const quickActions = [
    {
      title: 'New Order',
      description: 'Place a digital service order',
      to: '/dashboard/new-order',
      icon: PlusCircle,
      gradient: 'from-blue-600/20 to-cyan-500/15 border-blue-500/30',
      iconColor: 'text-cyan-300',
    },
    {
      title: 'All Services',
      description: 'Browse verified catalog',
      to: '/dashboard/services',
      icon: Layers,
      gradient: 'from-indigo-600/20 to-blue-500/15 border-indigo-500/30',
      iconColor: 'text-indigo-300',
    },
    {
      title: 'My Orders',
      description: 'Track active & completed',
      to: '/dashboard/orders',
      icon: ClipboardList,
      gradient: 'from-purple-600/20 to-indigo-500/15 border-purple-500/30',
      iconColor: 'text-purple-300',
    },
    {
      title: 'Add Funds',
      description: 'Instant UPI wallet top-up',
      to: '/dashboard/wallet?addFunds=true',
      icon: Wallet,
      gradient: 'from-cyan-600/20 to-emerald-500/15 border-cyan-500/30',
      iconColor: 'text-emerald-300',
    },
  ];

  const statCards = [
    {
      label: 'Wallet Balance',
      value: formatCurrency(animWalletBalance, currency),
      subtext: 'Available balance',
      icon: Wallet,
      iconBg: 'from-blue-600 to-cyan-500',
      hoverBorder: 'hover:border-cyan-500/40',
    },
    {
      label: 'Total Spent',
      value: formatCurrency(animTotalSpent, currency),
      subtext: 'Cumulative order spend',
      icon: TrendingUp,
      iconBg: 'from-indigo-600 to-purple-500',
      hoverBorder: 'hover:border-purple-500/40',
    },
    {
      label: 'Total Orders',
      value: animTotalOrders.toLocaleString(),
      subtext: 'All-time submitted',
      icon: ShoppingBag,
      iconBg: 'from-blue-600 to-indigo-500',
      hoverBorder: 'hover:border-blue-500/40',
    },
    {
      label: 'Completed',
      value: animCompleted.toLocaleString(),
      subtext: 'Delivered orders',
      icon: CheckCircle2,
      iconBg: 'from-emerald-600 to-cyan-500',
      hoverBorder: 'hover:border-emerald-500/40',
    },
    {
      label: 'Pending',
      value: animPending.toLocaleString(),
      subtext: 'Pending & processing',
      icon: Clock,
      iconBg: 'from-sky-600 to-indigo-500',
      hoverBorder: 'hover:border-sky-500/40',
    },
  ];

  return (
    <div className="space-y-7">
      {/* Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900/95 via-[#0b1736] to-indigo-950/75 border border-blue-500/25 p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-xl">
        <div className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full bg-blue-600/15 blur-3xl" />

        <div className="relative flex items-center gap-4 min-w-0">
          {user?.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'User'}
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border-2 border-blue-400/70 shadow-lg shrink-0"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 border border-blue-400/40 flex items-center justify-center text-2xl font-bold text-white shrink-0">
              {(user?.displayName || user?.email || 'U')[0].toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 mb-1">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Welcome back to VAULT PANEL</span>
            </div>
            <h2 className="text-lg sm:text-2xl font-extrabold text-white tracking-tight truncate">
              Hello, {user?.displayName || 'Valued Member'}!
            </h2>
            <p className="text-xs text-slate-400 font-mono mt-0.5 truncate">{user?.email}</p>
          </div>
        </div>

        <div className="relative flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/dashboard/wallet?addFunds=true"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-blue-400/30 text-xs sm:text-sm font-semibold text-blue-200 hover:text-white transition-all active:scale-[0.98]"
          >
            <Plus className="w-4 h-4 text-cyan-400" />
            <span>Add Funds</span>
          </Link>
          <Link
            to="/dashboard/new-order"
            className="btn-shimmer inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-xs sm:text-sm font-bold text-white shadow-lg shadow-blue-600/30 transition-all active:scale-[0.98]"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Place New Order</span>
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 5 Animated Statistic Cards */}
      {loading ? (
        <CardsSkeleton count={5} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className={`group rounded-2xl bg-slate-900/75 backdrop-blur border border-slate-800/90 ${card.hoverBorder} p-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-blue-950/40`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {card.label}
                  </span>
                  <div
                    className={`w-9 h-9 rounded-xl bg-gradient-to-br ${card.iconBg} flex items-center justify-center shadow-md transition-transform duration-300 group-hover:scale-105`}
                  >
                    <Icon className="w-4 h-4 text-white" />
                  </div>
                </div>
                <div className="text-2xl font-extrabold text-white tracking-tight truncate">
                  {card.value}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">{card.subtext}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Actions */}
      <div>
        <h3 className="text-sm sm:text-base font-bold text-white mb-3.5">Quick Actions</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.title}
                to={action.to}
                className="group rounded-2xl bg-slate-900/65 hover:bg-slate-900 border border-slate-800 hover:border-blue-500/40 p-4 sm:p-5 transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.99] flex flex-col justify-between"
              >
                <div className="flex items-center justify-between mb-3.5">
                  <div
                    className={`w-10 h-10 rounded-xl bg-gradient-to-br border flex items-center justify-center ${action.gradient}`}
                  >
                    <Icon className={`w-5 h-5 ${action.iconColor}`} />
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-slate-500 group-hover:text-blue-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white group-hover:text-cyan-300 transition-colors">
                    {action.title}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">{action.description}</div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Recent Orders + Live Activity & Recent Transactions */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Recent Orders (2 cols) */}
        <div className="xl:col-span-2 space-y-3.5 min-w-0">
          <div className="flex items-center justify-between">
            <h3 className="text-sm sm:text-base font-bold text-white">Recent Orders</h3>
            <Link
              to="/dashboard/orders"
              className="text-xs font-semibold text-blue-400 hover:text-cyan-300 hover:underline"
            >
              View All Orders
            </Link>
          </div>

          {loading ? (
            <TableSkeleton rows={4} />
          ) : orders.length === 0 ? (
            <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-10 text-center">
              <ClipboardList className="w-10 h-10 text-slate-600 mx-auto mb-3" />
              <h4 className="text-sm font-bold text-white mb-1">No orders placed yet</h4>
              <p className="text-xs text-slate-400 max-w-sm mx-auto mb-4">
                Browse available admin-approved services and place your first order when ready.
              </p>
              <Link
                to="/dashboard/services"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-xs font-semibold text-white transition-all"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Browse Services</span>
              </Link>
            </div>
          ) : (
            <div className="rounded-2xl bg-slate-900/65 border border-slate-800 overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-slate-800 text-slate-400 text-[11px] uppercase bg-slate-950/40">
                  <tr>
                    <th className="px-4 py-3.5">Order ID</th>
                    <th className="px-4 py-3.5">Service</th>
                    <th className="px-4 py-3.5">Qty</th>
                    <th className="px-4 py-3.5">Amount</th>
                    <th className="px-4 py-3.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {orders.slice(0, 6).map((order) => (
                    <tr key={order.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="px-4 py-3.5 font-mono text-xs text-cyan-300 whitespace-nowrap">
                        {order.orderId}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-white max-w-[200px] truncate">
                        {order.serviceName}
                      </td>
                      <td className="px-4 py-3.5 text-slate-300 whitespace-nowrap">
                        {order.quantity.toLocaleString()}
                      </td>
                      <td className="px-4 py-3.5 text-slate-200 font-semibold whitespace-nowrap">
                        {formatCurrency(order.totalAmount, currency)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getOrderStatusBadge(
                            order.status
                          )}`}
                        >
                          {order.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Live Activity Feed & Recent Transactions (1 col) */}
        <div className="space-y-3.5 min-w-0">
          <div className="flex items-center justify-between">
            <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-400" />
              <span>Live Activity &amp; Wallet</span>
            </h3>
            <Link
              to="/dashboard/transactions"
              className="text-xs font-semibold text-blue-400 hover:text-cyan-300 hover:underline"
            >
              All Transactions
            </Link>
          </div>

          {loading ? (
            <TableSkeleton rows={4} />
          ) : liveActivityFeed.length === 0 ? (
            <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-8 text-center text-xs text-slate-400">
              Your real-time order updates, deposits, and announcements will appear here.
            </div>
          ) : (
            <div className="rounded-2xl bg-slate-900/65 border border-slate-800 divide-y divide-slate-800/70">
              {liveActivityFeed.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 flex items-start gap-3 hover:bg-slate-800/30 transition-colors"
                >
                  <div className="w-8 h-8 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                    {item.kind === 'announcement' ? (
                      <Megaphone className="w-4 h-4 text-blue-400" />
                    ) : item.kind === 'order' ? (
                      <ShoppingBag className="w-4 h-4 text-cyan-400" />
                    ) : item.title.toLowerCase().includes('deposit') ||
                      item.title.toLowerCase().includes('refund') ? (
                      <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <ArrowOut className="w-4 h-4 text-indigo-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white truncate">
                        {item.title}
                      </span>
                      {item.statusBadge && (
                        <span className="px-1.5 py-0.5 rounded-md bg-blue-500/15 border border-blue-500/30 text-[10px] font-semibold text-blue-200 shrink-0">
                          {item.statusBadge}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">{item.subtitle}</p>
                    <span className="text-[10px] text-slate-500 block mt-1">
                      {item.date ? formatDate(item.date as any) : 'Recent'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
