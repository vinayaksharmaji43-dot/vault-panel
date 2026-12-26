import React, { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Layers,
  Globe,
  FileCheck,
  ClipboardList,
  Wallet,
  CreditCard,
  TrendingUp,
  LifeBuoy,
  Bell,
  Megaphone,
  BarChart3,
  BookOpen,
  Settings,
  ScrollText,
  LogOut,
  Menu,
  X,
  ExternalLink,
  ChevronRight,
  Smartphone,
  Sparkles,
  ArrowRight,
  Compass,
  Code2,
  KeyRound,
  PieChart,
} from 'lucide-react';
import { VaultBrandIcon } from '../VaultBrandIcon';
import { AdminNotificationBell } from './AdminNotificationBell';
import { useAuth } from '../../context/AuthContext';
import {
  enableAdminPushOnDevice,
  isWebPushBrowserSupported,
} from '../../lib/adminNotificationsClient';
import { supabase } from '../../lib/supabase';
import { formatCurrency } from '../../lib/formatters';
import {
  ADMIN_ORDERS_ALERT_EVENT,
  getUnseenOrderIds,
  playNewOrderChime,
} from '../../lib/adminOrderAlerts';

const ADMIN_NAV_ITEMS = [
  { label: 'Overview', to: '/admin', icon: LayoutDashboard, end: true },
  { label: 'User Management', to: '/admin/users', icon: Users },
  { label: 'Manual Services', to: '/admin/services', icon: Layers },
  { label: 'API Providers', to: '/admin/providers', icon: Globe },
  { label: 'API Management', to: '/admin/api-clients', icon: KeyRound },
  { label: 'API Orders', to: '/admin/api-orders', icon: Code2 },
  { label: 'API Services', to: '/admin/api-services', icon: Layers },
  { label: 'API Analytics', to: '/admin/api-analytics', icon: PieChart },
  { label: 'Import & Approve', to: '/admin/import-services', icon: FileCheck },
  { label: 'APPs OTP', to: '/admin/apps-otp', icon: Smartphone },
  { label: 'Order Management', to: '/admin/orders', icon: ClipboardList },
  { label: 'Wallet Management', to: '/admin/wallets', icon: Wallet },
  { label: 'Payment Management', to: '/admin/payments', icon: CreditCard },
  { label: 'Pricing & Profit', to: '/admin/pricing', icon: TrendingUp },
  { label: 'Support Tickets', to: '/admin/support', icon: LifeBuoy },
  { label: 'Announcements', to: '/admin/announcements', icon: Megaphone },
  { label: 'Tutorial Management', to: '/admin/tutorial', icon: Compass },
  { label: 'Notifications', to: '/admin/notifications', icon: Bell },
  { label: 'Reports & Analytics', to: '/admin/reports', icon: BarChart3 },
  { label: 'Blog Management', to: '/admin/blog', icon: BookOpen, badge: 'Soon' },
  { label: 'Settings', to: '/admin/settings', icon: Settings },
  { label: 'Activity Logs', to: '/admin/activity-logs', icon: ScrollText },
];

export const AdminLayout: React.FC = () => {
  const { user, userProfile, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showPushPrompt, setShowPushPrompt] = useState(() => {
    if (!isWebPushBrowserSupported()) return false;
    if (typeof Notification === 'undefined' || Notification.permission !== 'default') return false;
    try {
      return localStorage.getItem('vp_admin_push_prompt_dismissed') !== '1';
    } catch {
      return true;
    }
  });
  const [enablingPush, setEnablingPush] = useState(false);
  const [unseenOrderCount, setUnseenOrderCount] = useState(0);
  const [liveOrderAlert, setLiveOrderAlert] = useState<{
    id: string;
    serviceName: string;
    totalAmount: number;
  } | null>(null);

  const knownOrderIdsRef = useRef<Set<string> | null>(null);
  const latestOrdersSnapshotRef = useRef<
    Array<{ id: string; serviceName: string; totalAmount: number; status?: string; createdAt?: string }>
  >([]);

  useEffect(() => {
    let cancelled = false;

    const refreshAlertCountFromSnapshot = () => {
      const list = latestOrdersSnapshotRef.current;
      const unseenIds = getUnseenOrderIds(list);
      if (!cancelled) {
        setUnseenOrderCount(unseenIds.length);
      }
    };

    const pollRecentOrders = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      try {
        const { data } = await supabase
          .from('orders')
          .select('id,service_name,total_amount,status,created_at')
          .order('created_at', { ascending: false })
          .limit(10);
        if (cancelled || !Array.isArray(data)) return;

        const mapped = data.map((row: any) => ({
          id: String(row.id),
          serviceName: String(row.service_name || 'New Service Order'),
          totalAmount: Number(row.total_amount || 0),
          status: row.status ? String(row.status) : undefined,
          createdAt: row.created_at ? String(row.created_at) : undefined,
        }));

        if (knownOrderIdsRef.current === null) {
          knownOrderIdsRef.current = new Set(mapped.map((o) => o.id));
        } else {
          const newArrivals = mapped.filter((o) => !knownOrderIdsRef.current!.has(o.id));
          if (newArrivals.length > 0) {
            for (const o of newArrivals) {
              knownOrderIdsRef.current!.add(o.id);
            }
            const newest = newArrivals[0];
            setLiveOrderAlert({
              id: newest.id,
              serviceName: newest.serviceName,
              totalAmount: newest.totalAmount,
            });
            playNewOrderChime();
          }
        }

        latestOrdersSnapshotRef.current = mapped;
        refreshAlertCountFromSnapshot();
      } catch {
        // ignore transient poll error
      }
    };

    void pollRecentOrders();
    const interval = window.setInterval(() => {
      void pollRecentOrders();
    }, 45000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void pollRecentOrders();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const handleSyncEvent = () => {
      refreshAlertCountFromSnapshot();
    };
    window.addEventListener(ADMIN_ORDERS_ALERT_EVENT, handleSyncEvent);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener(ADMIN_ORDERS_ALERT_EVENT, handleSyncEvent);
    };
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const currentNav =
    ADMIN_NAV_ITEMS.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    ) || ADMIN_NAV_ITEMS[0];

  const roleBadge = userProfile?.role === 'super_admin' ? 'Super Admin' :
    userProfile?.role === 'admin' ? 'Admin' : 'Support';

  const renderNavLinks = (onItemClick?: () => void) => (
    <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto scrollbar-thin">
      {ADMIN_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isOrderMgmt = item.to === '/admin/orders';
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onItemClick}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-200 group ${
                isActive
                  ? 'bg-gradient-to-r from-amber-600/90 to-orange-600/80 text-white shadow-md shadow-amber-600/15'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`
            }
          >
            <Icon className="w-4 h-4 flex-shrink-0" />
            <span className="flex-1 truncate">{item.label}</span>
            {isOrderMgmt && unseenOrderCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-extrabold shadow-sm shadow-emerald-500/30 animate-pulse">
                {unseenOrderCount} New
              </span>
            ) : item.badge ? (
              <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold uppercase tracking-wider">
                {item.badge}
              </span>
            ) : null}
            <ChevronRight className="w-3 h-3 opacity-0 group-hover:opacity-50 transition-opacity flex-shrink-0" />
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-slate-950 border-r border-slate-800/80 z-30">
        {/* Brand */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800/80">
          <Link to="/admin" className="flex items-center gap-2.5">
            <VaultBrandIcon className="w-9 h-9 border-amber-400/50 shadow-amber-500/20" />
            <div>
              <span className="text-base font-extrabold tracking-tight text-white">
                VAULT <span className="text-amber-400">PANEL</span>
              </span>
              <span className="block text-[10px] text-amber-400/70 uppercase tracking-wider -mt-1 font-semibold">
                Admin Panel
              </span>
            </div>
          </Link>
        </div>

        {/* Admin Info */}
        <div className="px-4 py-3 border-b border-slate-800/80">
          <div className="flex items-center gap-2.5">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Admin'}
                className="w-8 h-8 rounded-full border border-amber-400/60"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-amber-600 text-white flex items-center justify-center text-xs font-bold">
                {(user?.displayName || user?.email || 'A')[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-white truncate">
                {user?.displayName || 'Admin'}
              </div>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 font-bold">
                {roleBadge}
              </span>
            </div>
          </div>
        </div>

        {renderNavLinks()}

        {/* Bottom Actions */}
        <div className="p-3 border-t border-slate-800/80 space-y-1">
          <Link
            to="/dashboard"
            className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800/60 transition-colors"
          >
            <span>User Dashboard</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <Link
            to="/"
            className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800/60 transition-colors"
          >
            <span>Public Website</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-semibold text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 transition-all cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-slate-950 border-r border-slate-800 flex flex-col h-full z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800/80">
              <div className="flex items-center gap-2.5">
                <VaultBrandIcon className="w-8 h-8 border-amber-400/50" />
                <span className="text-base font-extrabold text-white">
                  VAULT <span className="text-amber-400">PANEL</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {renderNavLinks(() => setSidebarOpen(false))}

            <div className="p-3 border-t border-slate-800/80">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-semibold text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-14 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 border border-slate-800"
              aria-label="Open sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-white truncate">
              {currentNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {unseenOrderCount > 0 && (
              <Link
                to="/admin/orders"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500/20 via-cyan-500/20 to-indigo-500/20 border border-emerald-400/50 text-emerald-200 hover:brightness-110 text-xs font-bold shadow-sm shadow-emerald-500/20 transition-all"
              >
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                </span>
                <span>
                  {unseenOrderCount} New Order{unseenOrderCount > 1 ? 's' : ''}
                </span>
              </Link>
            )}
            <AdminNotificationBell />
          </div>
        </header>

        {/* Live Floating New-Order Alert Popup across Admin Panel */}
        {liveOrderAlert && location.pathname !== '/admin/orders' && (
          <div className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 sm:w-96 rounded-2xl p-[1.5px] bg-gradient-to-r from-emerald-400 via-cyan-400 to-indigo-500 shadow-2xl shadow-emerald-500/30 animate-slide-in-right">
            <div className="rounded-[14.5px] bg-slate-950/95 backdrop-blur-xl p-4 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center shrink-0 text-slate-950 shadow-md">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-emerald-300 uppercase tracking-wider">
                    New Order Arrived!
                  </span>
                  <button
                    type="button"
                    onClick={() => setLiveOrderAlert(null)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Dismiss new order alert"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs font-semibold text-white truncate mt-0.5">
                  {liveOrderAlert.serviceName}
                </p>
                <div className="flex items-center justify-between gap-2 mt-2">
                  <span className="text-[11px] font-mono text-amber-300 font-bold">
                    {liveOrderAlert.id} • {formatCurrency(liveOrderAlert.totalAmount)}
                  </span>
                  <Link
                    to="/admin/orders"
                    onClick={() => setLiveOrderAlert(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 text-[11px] font-extrabold hover:brightness-110 transition-all"
                  >
                    <span>Open Orders</span>
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {showPushPrompt && (
            <div className="mb-5 p-4 rounded-2xl bg-gradient-to-r from-[#2B3BFF]/20 via-[#0B0D1A] to-indigo-950/60 border border-[#5265FF]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#2B3BFF]/25 border border-[#5265FF]/40 flex items-center justify-center text-[#9AA8FF] shrink-0">
                  <Bell className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-white">
                    Enable Admin Push Notifications
                  </div>
                  <div className="text-[11px] text-slate-300">
                    Get instant alerts on your phone &amp; laptop for new orders, tickets, and deposits.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.setItem('vp_admin_push_prompt_dismissed', '1');
                    } catch {}
                    setShowPushPrompt(false);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  Later
                </button>
                <button
                  type="button"
                  disabled={enablingPush}
                  onClick={async () => {
                    setEnablingPush(true);
                    try {
                      await enableAdminPushOnDevice();
                      setShowPushPrompt(false);
                    } catch {
                      setShowPushPrompt(false);
                    } finally {
                      setEnablingPush(false);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#2B3BFF] to-[#5265FF] text-white text-xs font-bold hover:brightness-110 cursor-pointer disabled:opacity-60"
                >
                  {enablingPush ? 'Enabling...' : 'Enable Push'}
                </button>
              </div>
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
};
