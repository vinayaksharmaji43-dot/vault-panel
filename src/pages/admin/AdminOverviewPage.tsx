import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  ShoppingBag,
  Clock,
  CheckCircle,
  XCircle,
  IndianRupee,
  Wallet,
  ArrowUpRight,
  TrendingUp,
  FileCheck,
  LifeBuoy,
  PlusCircle,
  RefreshCw,
} from 'lucide-react';
import {
  collection,
  query,
  getDocs,
  orderBy,
  limit,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { formatCurrency } from '../../lib/formatters';
import type { AdminDashboardStats, AdminOrderDoc, AdminSupportTicket } from '../../types/admin';
import type { UserProfile } from '../../types/dashboard';

export const AdminOverviewPage: React.FC = () => {
  const [stats, setStats] = useState<AdminDashboardStats>({
    totalUsers: 0,
    activeUsers: 0,
    totalOrders: 0,
    pendingOrders: 0,
    processingOrders: 0,
    completedOrders: 0,
    cancelledOrders: 0,
    totalDeposits: 0,
    totalWalletBalance: 0,
    totalSales: 0,
  });
  const [recentOrders, setRecentOrders] = useState<AdminOrderDoc[]>([]);
  const [recentUsers, setRecentUsers] = useState<UserProfile[]>([]);
  const [pendingTickets, setPendingTickets] = useState<AdminSupportTicket[]>([]);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  const fetchOverviewData = async () => {
    setLoading(true);
    try {
      const tixQuery = query(collection(db, 'supportTickets'), orderBy('createdAt', 'desc'), limit(5));

      // Fetch all overview collections concurrently
      const [usersRes, ordersRes, walletsRes, impRes, tixRes] = await Promise.allSettled([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'orders')),
        getDocs(collection(db, 'wallets')),
        getDocs(collection(db, 'importedServices')),
        getDocs(tixQuery),
      ]);

      // 1. Process Users
      let activeU = 0;
      let totalUsersCount = 0;
      const uList: UserProfile[] = [];
      if (usersRes.status === 'fulfilled') {
        totalUsersCount = usersRes.value.size;
        usersRes.value.forEach((d) => {
          const u = d.data() as UserProfile;
          uList.push(u);
          if (u.status === 'active') activeU++;
        });
      }

      // 2. Process Orders
      let pendingO = 0;
      let procO = 0;
      let compO = 0;
      let cancO = 0;
      let sales = 0;
      let totalOrdersCount = 0;
      const oList: AdminOrderDoc[] = [];
      if (ordersRes.status === 'fulfilled') {
        totalOrdersCount = ordersRes.value.size;
        ordersRes.value.forEach((d) => {
          const o = { id: d.id, ...d.data() } as AdminOrderDoc;
          oList.push(o);
          if (o.status === 'Pending') pendingO++;
          if (o.status === 'Processing') procO++;
          if (o.status === 'Completed') compO++;
          if (o.status === 'Cancelled' || o.status === 'Failed') cancO++;
          sales += o.totalAmount || 0;
        });
      }

      // 3. Process Wallets
      let totalBal = 0;
      let totalDep = 0;
      if (walletsRes.status === 'fulfilled') {
        walletsRes.value.forEach((d) => {
          const w = d.data();
          totalBal += w.availableBalance || 0;
          totalDep += w.totalDeposits || 0;
        });
      }

      // 4. Process Pending Imported Services
      let pImp = 0;
      if (impRes.status === 'fulfilled') {
        impRes.value.forEach((d) => {
          if (d.data().status === 'Pending') pImp++;
        });
      }
      setPendingApprovalsCount(pImp);

      // 5. Process Tickets
      const tList: AdminSupportTicket[] = [];
      if (tixRes.status === 'fulfilled') {
        tixRes.value.forEach((d) => {
          const t = { id: d.id, ...d.data() } as AdminSupportTicket;
          if (t.status === 'Open' || t.status === 'In Progress') {
            tList.push(t);
          }
        });
      }
      setPendingTickets(tList);

      setStats({
        totalUsers: totalUsersCount,
        activeUsers: activeU,
        totalOrders: totalOrdersCount,
        pendingOrders: pendingO,
        processingOrders: procO,
        completedOrders: compO,
        cancelledOrders: cancO,
        totalDeposits: totalDep,
        totalWalletBalance: totalBal,
        totalSales: sales,
      });

      // Sort recent orders & users
      oList.sort((a, b) => {
        const tA = (a.createdAt as any)?.seconds || 0;
        const tB = (b.createdAt as any)?.seconds || 0;
        return tB - tA;
      });
      setRecentOrders(oList.slice(0, 5));

      uList.sort((a, b) => {
        const tA = (a.createdAt as any)?.seconds || 0;
        const tB = (b.createdAt as any)?.seconds || 0;
        return tB - tA;
      });
      setRecentUsers(uList.slice(0, 5));
    } catch (err) {
      console.error('Error fetching admin dashboard overview data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverviewData();
  }, []);

  const statCards = [
    { label: 'Total Users', value: stats.totalUsers, icon: Users, color: 'text-blue-400', border: 'border-blue-500/20' },
    { label: 'Active Users', value: stats.activeUsers, icon: Users, color: 'text-emerald-400', border: 'border-emerald-500/20' },
    { label: 'Total Orders', value: stats.totalOrders, icon: ShoppingBag, color: 'text-purple-400', border: 'border-purple-500/20' },
    { label: 'Pending Orders', value: stats.pendingOrders, icon: Clock, color: 'text-amber-400', border: 'border-amber-500/20' },
    { label: 'Processing Orders', value: stats.processingOrders, icon: RefreshCw, color: 'text-cyan-400', border: 'border-cyan-500/20' },
    { label: 'Completed Orders', value: stats.completedOrders, icon: CheckCircle, color: 'text-emerald-400', border: 'border-emerald-500/20' },
    { label: 'Cancelled / Failed', value: stats.cancelledOrders, icon: XCircle, color: 'text-rose-400', border: 'border-rose-500/20' },
    { label: 'Total Sales (Revenue)', value: formatCurrency(stats.totalSales, 'INR'), icon: TrendingUp, color: 'text-amber-400', border: 'border-amber-500/20' },
    { label: 'Total Deposits', value: formatCurrency(stats.totalDeposits, 'INR'), icon: IndianRupee, color: 'text-emerald-400', border: 'border-emerald-500/20' },
    { label: 'User Wallet Liability', value: formatCurrency(stats.totalWalletBalance, 'INR'), icon: Wallet, color: 'text-indigo-400', border: 'border-indigo-500/20' },
  ];

  return (
    <div className="space-y-6">
      {/* Header and Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Admin Overview</h1>
          <p className="text-sm text-slate-400">Real-time system statistics and platform operations</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={fetchOverviewData}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 hover:text-white transition-all cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-400' : ''}`} />
            <span>Refresh</span>
          </button>
          <Link
            to="/admin/services"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/30 text-xs font-semibold text-amber-300 transition-all"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Add Service</span>
          </Link>
          <Link
            to="/admin/wallets"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-xs font-semibold text-white shadow-lg shadow-amber-600/20 hover:brightness-110 transition-all"
          >
            <IndianRupee className="w-3.5 h-3.5" />
            <span>Manage Wallets</span>
          </Link>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {statCards.map((card, i) => {
          const Icon = card.icon;
          return (
            <div
              key={i}
              className={`p-4 rounded-2xl bg-slate-900/60 backdrop-blur border ${card.border} hover:bg-slate-900/90 transition-all shadow-sm`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-medium text-slate-400 truncate">{card.label}</span>
                <Icon className={`w-4 h-4 ${card.color}`} />
              </div>
              <div className="text-lg sm:text-xl font-bold text-white tracking-tight">
                {loading ? <span className="text-slate-600 text-sm animate-pulse">Loading...</span> : card.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Action alerts banner if any approvals or tickets pending */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Link
          to="/admin/import-services"
          className="flex items-center justify-between p-4 rounded-2xl bg-gradient-to-r from-purple-950/40 to-slate-900/80 border border-purple-800/30 hover:border-purple-600/50 transition-all group"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400">
              <FileCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">Pending Service Approvals</div>
              <div className="text-xs text-slate-400">
                {pendingApprovalsCount} imported service{pendingApprovalsCount === 1 ? '' : 's'} awaiting review
              </div>
            </div>
          </div>
          <ArrowUpRight className="w-4 h-4 text-purple-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
        </Link>

        <Link
          to="/admin/support"
          className="flex items-center justify-between p-4 rounded-2xl bg-gradient-to-r from-amber-950/40 to-slate-900/80 border border-amber-800/30 hover:border-amber-600/50 transition-all group"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <LifeBuoy className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">Open Support Tickets</div>
              <div className="text-xs text-slate-400">
                {pendingTickets.length} ticket{pendingTickets.length === 1 ? '' : 's'} needing support response
              </div>
            </div>
          </div>
          <ArrowUpRight className="w-4 h-4 text-amber-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
        </Link>
      </div>

      {/* Two-column layout for Recent Orders & Recent Users */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Orders */}
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">Recent Orders</h2>
            </div>
            <Link to="/admin/orders" className="text-xs text-amber-400 hover:text-amber-300 font-medium">
              View All Orders →
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2 font-medium">Order ID</th>
                  <th className="pb-2 font-medium">Service</th>
                  <th className="pb-2 font-medium">Amount</th>
                  <th className="pb-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {recentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500">
                      No orders placed yet.
                    </td>
                  </tr>
                ) : (
                  recentOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-800/40">
                      <td className="py-2.5 font-mono text-slate-300">{o.orderId || o.id}</td>
                      <td className="py-2.5 text-slate-200 max-w-[160px] truncate">{o.serviceName}</td>
                      <td className="py-2.5 text-amber-400 font-semibold">{formatCurrency(o.totalAmount, 'INR')}</td>
                      <td className="py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            o.status === 'Completed'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : o.status === 'Processing'
                              ? 'bg-cyan-500/15 text-cyan-400'
                              : o.status === 'Pending'
                              ? 'bg-amber-500/15 text-amber-400'
                              : 'bg-rose-500/15 text-rose-400'
                          }`}
                        >
                          {o.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Registrations */}
        <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-400" />
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">Recent Users</h2>
            </div>
            <Link to="/admin/users" className="text-xs text-blue-400 hover:text-blue-300 font-medium">
              Manage Users →
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2 font-medium">User</th>
                  <th className="pb-2 font-medium">Email</th>
                  <th className="pb-2 font-medium">Role</th>
                  <th className="pb-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {recentUsers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500">
                      No users registered yet.
                    </td>
                  </tr>
                ) : (
                  recentUsers.map((u) => (
                    <tr key={u.uid} className="hover:bg-slate-800/40">
                      <td className="py-2.5 font-medium text-white flex items-center gap-2">
                        {u.photoURL ? (
                          <img src={u.photoURL} alt="" className="w-5 h-5 rounded-full" />
                        ) : (
                          <div className="w-5 h-5 rounded-full bg-slate-700 text-[10px] flex items-center justify-center font-bold">
                            {(u.displayName || u.email || 'U')[0].toUpperCase()}
                          </div>
                        )}
                        <span className="truncate max-w-[100px]">{u.displayName || 'User'}</span>
                      </td>
                      <td className="py-2.5 text-slate-300 max-w-[140px] truncate">{u.email}</td>
                      <td className="py-2.5 capitalize text-slate-400">{u.role}</td>
                      <td className="py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            u.status === 'active'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-rose-500/15 text-rose-400'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
