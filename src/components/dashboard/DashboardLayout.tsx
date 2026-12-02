import React, { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  Layers,
  PlusCircle,
  ClipboardList,
  Wallet,
  Receipt,
  LifeBuoy,
  Bell,
  User as UserIcon,
  Settings,
  LogOut,
  Shield,
  Menu,
  X,
  ExternalLink,
  Plus,
  Sparkles,
  MessageSquare,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency } from '../../lib/formatters';
import { fetchUserWalletAndTransactions } from '../../lib/walletApi';
import { fetchMySubscriptionOrders } from '../../lib/subscriptionsApi';

const NAV_ITEMS = [
  { label: 'Overview', to: '/dashboard', icon: LayoutDashboard, end: true },
  { label: 'Digital Subscriptions', to: '/dashboard/subscriptions', icon: Sparkles },
  { label: 'Subscription Orders', to: '/dashboard/subscription-orders', icon: MessageSquare },
  { label: 'All Services', to: '/dashboard/services', icon: Layers },
  { label: 'New Order', to: '/dashboard/new-order', icon: PlusCircle },
  { label: 'My Orders', to: '/dashboard/orders', icon: ClipboardList },
  { label: 'Wallet', to: '/dashboard/wallet', icon: Wallet },
  { label: 'Transaction History', to: '/dashboard/transactions', icon: Receipt },
  { label: 'Support Tickets', to: '/dashboard/support', icon: LifeBuoy },
  { label: 'Notifications', to: '/dashboard/notifications', icon: Bell },
  { label: 'My Profile', to: '/dashboard/profile', icon: UserIcon },
  { label: 'Settings', to: '/dashboard/settings', icon: Settings },
];

export const DashboardLayout: React.FC = () => {
  const { user, userProfile, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [walletCurrency, setWalletCurrency] = useState('INR');
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  const isOverviewPage =
    location.pathname === '/dashboard' || location.pathname === '/dashboard/';

  const syncHeaderWallet = useCallback(async () => {
    if (!user) return;
    try {
      const { wallet } = await fetchUserWalletAndTransactions(user.uid);
      setWalletBalance(Number(wallet.availableBalance || 0));
      setWalletCurrency(wallet.currency || 'INR');
    } catch {
      // keep existing value on transient network errors
    }
    try {
      const subOrders = await fetchMySubscriptionOrders();
      const unread = subOrders.reduce((acc, o) => acc + Number(o.unread_customer_count || 0), 0);
      setUnreadChatCount(unread);
    } catch {
      // ignore if subscriptions schema not migrated yet
    }
  }, [user]);

  useEffect(() => {
    syncHeaderWallet();
  }, [syncHeaderWallet, location.pathname]);

  useEffect(() => {
    const handleWalletEvent = () => {
      syncHeaderWallet();
    };
    window.addEventListener('vault:wallet-updated', handleWalletEvent);
    window.addEventListener('focus', handleWalletEvent);
    return () => {
      window.removeEventListener('vault:wallet-updated', handleWalletEvent);
      window.removeEventListener('focus', handleWalletEvent);
    };
  }, [syncHeaderWallet]);

  const isAdmin =
    user?.email?.toLowerCase() === 'vinayaksharmaji43@gmail.com' ||
    userProfile?.role === 'admin' ||
    userProfile?.role === 'super_admin' ||
    userProfile?.role === 'support';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const currentNav =
    NAV_ITEMS.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    ) || NAV_ITEMS[0];

  const renderNavLinks = (onItemClick?: () => void) => (
    <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onItemClick}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${
                isActive
                  ? 'bg-gradient-to-r from-indigo-600/90 to-cyan-600/80 text-white shadow-lg shadow-indigo-600/20 border border-indigo-400/30'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900/80'
              }`
            }
          >
            <Icon className="w-4 h-4 flex-shrink-0" />
            <span className="flex-1 truncate">{item.label}</span>
            {item.to === '/dashboard/subscription-orders' && unreadChatCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-cyan-400 text-slate-950 text-[10px] font-extrabold">
                {unreadChatCount}
              </span>
            )}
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
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
          <Link to="/dashboard" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 p-0.5 shadow-md shadow-indigo-500/20">
              <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
                <Shield className="w-4 h-4 text-cyan-400" />
              </div>
            </div>
            <div>
              <span className="text-base font-extrabold tracking-tight text-white">
                VAULT <span className="text-cyan-400">PANEL</span>
              </span>
              <span className="block text-[10px] text-slate-400 uppercase tracking-wider -mt-1">
                User Dashboard
              </span>
            </div>
          </Link>
        </div>

        {/* Navigation Links */}
        {renderNavLinks()}

        {/* Bottom Logout */}
        <div className="p-3 border-t border-slate-800/80 space-y-2">
          {isAdmin && (
            <Link
              to="/admin"
              className="flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-bold text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 transition-all"
            >
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-amber-400" />
                <span>Admin Panel</span>
              </div>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
          <Link
            to="/"
            className="flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-900 transition-colors"
          >
            <span>Public Overview</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-all cursor-pointer"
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
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
              <div className="flex items-center gap-2.5">
                <Shield className="w-5 h-5 text-cyan-400" />
                <span className="text-base font-extrabold text-white">
                  VAULT <span className="text-cyan-400">PANEL</span>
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
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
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
        <header className="sticky top-0 z-20 h-16 bg-slate-950/85 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-900 border border-slate-800"
              aria-label="Open sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-lg sm:text-xl font-bold text-white truncate">
              {currentNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {!isOverviewPage && (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Link
                  to="/dashboard/wallet"
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-emerald-500/35 text-xs font-bold text-white transition-colors"
                  title="Available Wallet Balance"
                >
                  <Wallet className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                  <span className="text-emerald-400 whitespace-nowrap">
                    {walletBalance === null
                      ? '₹...'
                      : formatCurrency(walletBalance, walletCurrency)}
                  </span>
                </Link>

                <Link
                  to="/dashboard/wallet?addFunds=true"
                  className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-xs font-bold text-white shadow-md shadow-emerald-600/20 transition-all whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>Add Funds</span>
                </Link>
              </div>
            )}

            {isAdmin && (
              <Link
                to="/admin"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-600 via-orange-600 to-rose-600 hover:brightness-110 text-white text-xs font-bold shadow-md shadow-amber-600/25 border border-amber-400/40 transition-all cursor-pointer animate-pulse"
              >
                <Shield className="w-3.5 h-3.5 text-amber-200" />
                <span>Admin Panel</span>
              </Link>
            )}

            <Link
              to="/dashboard/notifications"
              className="p-2 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
            </Link>

            <Link
              to="/dashboard/profile"
              className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-800 transition-colors"
            >
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User'}
                  className="w-7 h-7 rounded-full border border-cyan-400"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold">
                  {(user?.displayName || user?.email || 'U')[0].toUpperCase()}
                </div>
              )}
              <div className="hidden sm:block text-left">
                <div className="text-xs font-semibold text-white max-w-[140px] truncate">
                  {user?.displayName || 'User'}
                </div>
                <div className="text-[10px] text-slate-400 max-w-[140px] truncate">
                  {user?.email}
                </div>
              </div>
            </Link>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
