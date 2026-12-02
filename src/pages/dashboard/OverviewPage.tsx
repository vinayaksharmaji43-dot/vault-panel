import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  query,
  where,
  getDocs,
} from 'firebase/firestore';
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
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate, getOrderStatusBadge } from '../../lib/formatters';
import { fetchUserWalletAndTransactions } from '../../lib/walletApi';
import { CardsSkeleton, TableSkeleton } from '../../components/dashboard/LoadingSkeleton';
import type { OrderDoc } from '../../types/dashboard';

export const OverviewPage: React.FC = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [walletBalance, setWalletBalance] = useState(0);
  const [currency, setCurrency] = useState('INR');
  const [orders, setOrders] = useState<OrderDoc[]>([]);

  useEffect(() => {
    let active = true;

    async function loadDashboardStats() {
      if (!user) return;
      setLoading(true);
      setError(null);
      try {
        const ordersQuery = query(
          collection(db, 'orders'),
          where('userId', '==', user.uid)
        );

        // Fetch wallet and orders concurrently with a 3.5s timeout guarantee
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Network timeout')), 3500)
        );

        const fetchPromise = Promise.allSettled([
          fetchUserWalletAndTransactions(user.uid),
          getDocs(ordersQuery),
        ]);

        const results = (await Promise.race([fetchPromise, timeoutPromise])) as PromiseSettledResult<any>[];

        if (!active) return;

        // Process wallet
        if (results[0].status === 'fulfilled' && results[0].value?.wallet) {
          const w = results[0].value.wallet;
          setWalletBalance(Number(w.availableBalance || 0));
          setCurrency(w.currency || 'INR');
        }

        // Process orders
        if (results[1].status === 'fulfilled' && results[1].value.docs) {
          const list = results[1].value.docs.map((d: any) => ({
            id: d.id,
            ...(d.data() as Omit<OrderDoc, 'id'>),
          }));
          list.sort((a: any, b: any) => {
            const ta = a.createdAt ? new Date(formatDate(a.createdAt)).getTime() : 0;
            const tb = b.createdAt ? new Date(formatDate(b.createdAt)).getTime() : 0;
            return tb - ta;
          });
          setOrders(list);
        }
      } catch (err) {
        if (active) {
          // Soft error fallback: don't crash or freeze UI
          console.warn('Dashboard stats fallback:', err);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDashboardStats();
    return () => {
      active = false;
    };
  }, [user]);

  const totalOrders = orders.length;
  const pendingOrders = orders.filter(
    (o) => o.status === 'Pending' || o.status === 'Processing'
  ).length;
  const completedOrders = orders.filter((o) => o.status === 'Completed').length;

  const quickActions = [
    {
      title: 'New Order',
      description: 'Place a new digital service order',
      to: '/dashboard/new-order',
      icon: PlusCircle,
      color: 'text-cyan-400',
      bg: 'bg-cyan-500/10 border-cyan-500/25',
    },
    {
      title: 'All Services',
      description: 'Browse admin-approved services',
      to: '/dashboard/services',
      icon: Layers,
      color: 'text-indigo-400',
      bg: 'bg-indigo-500/10 border-indigo-500/25',
    },
    {
      title: 'My Orders',
      description: 'Track active & completed orders',
      to: '/dashboard/orders',
      icon: ClipboardList,
      color: 'text-amber-400',
      bg: 'bg-amber-500/10 border-amber-500/25',
    },
    {
      title: 'Add Funds',
      description: 'Manage your VAULT PANEL wallet',
      to: '/dashboard/wallet',
      icon: Wallet,
      color: 'text-emerald-400',
      bg: 'bg-emerald-500/10 border-emerald-500/25',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Welcome Section */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900/90 via-slate-900 to-indigo-950/60 border border-slate-800 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          {user?.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'User'}
              className="w-16 h-16 rounded-2xl border-2 border-cyan-400/70 shadow-lg flex-shrink-0"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-indigo-600/30 border-2 border-indigo-400/70 flex items-center justify-center text-2xl font-bold text-white flex-shrink-0">
              {(user?.displayName || user?.email || 'U')[0].toUpperCase()}
            </div>
          )}
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-400 mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Welcome back to VAULT PANEL</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              Hello, {user?.displayName || 'Valued Member'}!
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 font-mono mt-0.5">
              {user?.email}
            </p>
          </div>
        </div>

        <Link
          to="/dashboard/new-order"
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-500 hover:from-indigo-500 hover:to-cyan-400 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition-all flex-shrink-0"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Place New Order</span>
        </Link>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 4 Dynamic Overview Cards */}
      {loading ? (
        <CardsSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 hover:border-emerald-500/30 transition-colors">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">Wallet Balance</span>
              <Wallet className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold text-white">
              {formatCurrency(walletBalance, currency)}
            </div>
            <div className="text-xs text-slate-400 mt-1">Available funds</div>
          </div>

          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 hover:border-indigo-500/30 transition-colors">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">Total Orders</span>
              <ShoppingBag className="w-5 h-5 text-indigo-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold text-white">{totalOrders}</div>
            <div className="text-xs text-slate-400 mt-1">All-time submitted orders</div>
          </div>

          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 hover:border-amber-500/30 transition-colors">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">Pending Orders</span>
              <Clock className="w-5 h-5 text-amber-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold text-white">{pendingOrders}</div>
            <div className="text-xs text-slate-400 mt-1">Pending &amp; processing</div>
          </div>

          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 hover:border-cyan-500/30 transition-colors">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">Completed Orders</span>
              <CheckCircle2 className="w-5 h-5 text-cyan-400" />
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold text-white">{completedOrders}</div>
            <div className="text-xs text-slate-400 mt-1">Successfully delivered</div>
          </div>
        </div>
      )}

      {/* Quick Actions */}
      <div>
        <h3 className="text-base font-bold text-white mb-4">Quick Actions</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.title}
                to={action.to}
                className="group rounded-2xl bg-slate-900/60 hover:bg-slate-900 border border-slate-800 hover:border-indigo-500/40 p-5 transition-all duration-200 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between mb-4">
                  <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${action.bg}`}>
                    <Icon className={`w-5 h-5 ${action.color}`} />
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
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

      {/* Recent Orders */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-white">Recent Orders</h3>
          <Link
            to="/dashboard/orders"
            className="text-xs font-semibold text-cyan-400 hover:underline"
          >
            View All Orders
          </Link>
        </div>

        {loading ? (
          <TableSkeleton rows={3} />
        ) : orders.length === 0 ? (
          <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-10 text-center">
            <ClipboardList className="w-10 h-10 text-slate-600 mx-auto mb-3" />
            <h4 className="text-sm font-bold text-white mb-1">No orders placed yet</h4>
            <p className="text-xs text-slate-400 max-w-sm mx-auto mb-4">
              Browse available admin-approved services and place your first order when ready.
            </p>
            <Link
              to="/dashboard/services"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors"
            >
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              <span>Browse Services</span>
            </Link>
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-800 text-slate-400 text-xs uppercase">
                <tr>
                  <th className="px-5 py-3.5">Order ID</th>
                  <th className="px-5 py-3.5">Service</th>
                  <th className="px-5 py-3.5">Qty</th>
                  <th className="px-5 py-3.5">Amount</th>
                  <th className="px-5 py-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {orders.slice(0, 5).map((order) => (
                  <tr key={order.id} className="hover:bg-slate-900/80">
                    <td className="px-5 py-3.5 font-mono text-xs text-cyan-300">{order.orderId}</td>
                    <td className="px-5 py-3.5 font-medium text-white">{order.serviceName}</td>
                    <td className="px-5 py-3.5 text-slate-300">{order.quantity.toLocaleString()}</td>
                    <td className="px-5 py-3.5 text-slate-200 font-semibold">
                      {formatCurrency(order.totalAmount)}
                    </td>
                    <td className="px-5 py-3.5">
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
    </div>
  );
};
