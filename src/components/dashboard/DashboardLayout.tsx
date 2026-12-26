import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  Wallet,
  Shield,
  ExternalLink,
  Plus,
  Search,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../admin/ToastProvider';
import { formatCurrency } from '../../lib/formatters';
import { fetchUserWalletAndTransactions } from '../../lib/walletApi';
import {
  fetchSitePlatformConfig,
  formatTelegramDisplay,
  getEffectiveSupportTelegram,
  hasSeenTelegramPopupThisLogin,
  markTelegramPopupSeenThisLogin,
  normalizeTelegramLink,
  type SitePlatformConfig,
} from '../../lib/siteConfigApi';
import { AnnouncementTopSlider } from '../AnnouncementTopSlider';
import { AnnouncementPopupModal } from '../AnnouncementPopupModal';
import { TelegramChannelPopupModal } from '../TelegramChannelPopupModal';
import { VaultBrandIcon } from '../VaultBrandIcon';
import { NotificationCenter } from './NotificationCenter';
import { GlobalSearchModal } from './GlobalSearchModal';
import { MobileBottomNav } from './MobileBottomNav';
import { MobileMoreDrawer } from './MobileMoreDrawer';
import { WebsiteTutorial } from './WebsiteTutorial';
import {
  fetchTutorialConfig,
  fetchUserTutorialStatus,
  markUserTutorialDone,
} from '../../lib/tutorialApi';
import type { TutorialConfig, UserTutorialStatus } from '../../lib/tutorialEngine';
import type { SiteAnnouncement } from '../../lib/announcementEngine';
import type { OrderDoc, TransactionDoc } from '../../types/dashboard';

interface NavSubItem {
  label: string;
  to: string;
  emoji: string;
  end?: boolean;
}

interface NavGroup {
  id: string;
  label: string;
  emoji: string;
  to?: string;
  end?: boolean;
  children?: NavSubItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'overview',
    label: 'Overview',
    to: '/dashboard',
    emoji: '📊',
    end: true,
  },
  {
    id: 'orders',
    label: 'Services & Orders',
    emoji: '🛍️',
    children: [
      { label: 'All Services', to: '/dashboard/services', emoji: '✨' },
      { label: 'Order Now', to: '/dashboard/new-order', emoji: '🚀' },
      { label: 'My Orders', to: '/dashboard/orders', emoji: '📦' },
    ],
  },
  {
    id: 'billing',
    label: 'Wallet & Billing',
    emoji: '💎',
    children: [
      { label: 'Wallet', to: '/dashboard/wallet', emoji: '💳' },
      { label: 'Transactions', to: '/dashboard/transactions', emoji: '🧾' },
    ],
  },
  {
    id: 'api-access',
    label: 'API Access',
    to: '/dashboard/api-access',
    emoji: '🔌',
  },
  {
    id: 'support',
    label: 'Support & Updates',
    emoji: '💬',
    children: [
      { label: 'Support Tickets', to: '/dashboard/support', emoji: '🎫' },
      { label: 'Notifications', to: '/dashboard/notifications', emoji: '📢' },
    ],
  },
  {
    id: 'account',
    label: 'Account',
    emoji: '👤',
    children: [
      { label: 'My Profile', to: '/dashboard/profile', emoji: '🪪' },
      { label: 'Settings', to: '/dashboard/settings', emoji: '⚙️' },
    ],
  },
];

const FLAT_NAV_ITEMS: NavSubItem[] = NAV_GROUPS.flatMap((g) =>
  g.children ? g.children : [{ label: g.label, to: g.to!, emoji: g.emoji, end: g.end }]
);

export const DashboardLayout: React.FC = () => {
  const { user, userProfile, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [moreOpen, setMoreOpen] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('vp_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    orders: true,
    billing: true,
    support: false,
    account: false,
  });

  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [walletCurrency, setWalletCurrency] = useState('INR');
  const [orders, setOrders] = useState<OrderDoc[]>([]);
  const [transactions, setTransactions] = useState<TransactionDoc[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [forcedAnnouncement, setForcedAnnouncement] = useState<SiteAnnouncement | null>(null);
  const [siteConfig, setSiteConfig] = useState<SitePlatformConfig | null>(null);
  const [telegramPopupOpen, setTelegramPopupOpen] = useState(false);
  const [checkingTelegramPopup, setCheckingTelegramPopup] = useState(true);
  const [tutorialConfig, setTutorialConfig] = useState<TutorialConfig | null>(null);
  const [userTutorialStatus, setUserTutorialStatus] = useState<UserTutorialStatus | null>(null);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tutorialMode, setTutorialMode] = useState<'auto' | 'replay'>('auto');
  const tutorialAutoStartedForUidRef = useRef<string | null>(null);

  const spawnSidebarRipple = useCallback((e: React.MouseEvent<HTMLElement>) => {
    const target = e.currentTarget;
    const rect = target.getBoundingClientRect();
    const x = e.clientX ? e.clientX - rect.left : rect.width / 2;
    const y = e.clientY ? e.clientY - rect.top : rect.height / 2;
    const ripple = document.createElement('span');
    ripple.className = 'sidebar-click-ripple';
    ripple.style.left = `${x}px`;
    ripple.style.top = `${y}px`;
    target.appendChild(ripple);
    window.setTimeout(() => {
      ripple.remove();
    }, 550);
  }, []);

  const prevSnapshotRef = useRef<{
    initialized: boolean;
    balance: number | null;
    orderStatuses: Map<string, string>;
  }>({
    initialized: false,
    balance: null,
    orderStatuses: new Map(),
  });

  const syncLiveDashboardState = useCallback(
    async (notifyChanges = false) => {
      if (!user) return;
      try {
        const { wallet, orders: loadedOrders, transactions: loadedTx } =
          await fetchUserWalletAndTransactions(user.uid);
        const nextBal = Number(wallet.availableBalance || 0);
        setWalletBalance(nextBal);
        setWalletCurrency(wallet.currency || 'INR');
        setOrders(loadedOrders);
        setTransactions(loadedTx);

        const prev = prevSnapshotRef.current;
        if (prev.initialized && notifyChanges) {
          // Detect real order status transitions
          for (const ord of loadedOrders) {
            const oldStatus = prev.orderStatuses.get(ord.id);
            if (oldStatus && oldStatus !== ord.status) {
              showToast(
                ord.status === 'Completed' ? 'success' : 'info',
                `Order #${ord.orderId} is now ${ord.status}`
              );
            }
          }
          // Detect wallet top-up / refund
          if (prev.balance !== null && nextBal > prev.balance + 0.01) {
            const diff = nextBal - prev.balance;
            showToast(
              'success',
              `Wallet credited +${formatCurrency(diff, wallet.currency || 'INR')}`
            );
          }
        }

        const nextStatusMap = new Map<string, string>();
        for (const ord of loadedOrders) {
          nextStatusMap.set(ord.id, ord.status);
        }
        prevSnapshotRef.current = {
          initialized: true,
          balance: nextBal,
          orderStatuses: nextStatusMap,
        };
      } catch {
        // Keep existing state on transient errors
      }
    },
    [user, showToast]
  );

  useEffect(() => {
    void syncLiveDashboardState(false);
  }, [syncLiveDashboardState, location.pathname]);

  // Live background sync every 30s + focus/wallet events
  useEffect(() => {
    const onWalletEvent = () => void syncLiveDashboardState(true);
    window.addEventListener('vault:wallet-updated', onWalletEvent);
    window.addEventListener('focus', onWalletEvent);

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncLiveDashboardState(true);
      }
    }, 30_000);

    return () => {
      window.removeEventListener('vault:wallet-updated', onWalletEvent);
      window.removeEventListener('focus', onWalletEvent);
      window.clearInterval(timer);
    };
  }, [syncLiveDashboardState]);

  // Keyboard shortcut Ctrl+K / Cmd+K for Global Search
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  // Show Telegram Channel & Admin popup first on login
  useEffect(() => {
    if (!user?.uid) {
      setCheckingTelegramPopup(false);
      return;
    }

    let mounted = true;
    const loadTelegramPopup = async () => {
      setCheckingTelegramPopup(true);
      try {
        const cfg = await fetchSitePlatformConfig();
        if (!mounted) return;
        setSiteConfig(cfg);
        const hasTelegramDetails = Boolean(
          cfg.telegramChannelUrl.trim() ||
            cfg.telegramSupportId.trim() ||
            cfg.telegramAdminId.trim()
        );
        if (
          cfg.telegramPopupEnabled !== false &&
          hasTelegramDetails &&
          !hasSeenTelegramPopupThisLogin(user.uid)
        ) {
          setTelegramPopupOpen(true);
        }
      } catch {
        // Non-fatal
      } finally {
        if (mounted) setCheckingTelegramPopup(false);
      }
    };

    void loadTelegramPopup();
    const onConfigUpdated = () => void loadTelegramPopup();
    window.addEventListener('vault:site-config-updated', onConfigUpdated);
    return () => {
      mounted = false;
      window.removeEventListener('vault:site-config-updated', onConfigUpdated);
    };
  }, [user?.uid]);

  const handleSkipTelegramPopup = () => {
    markTelegramPopupSeenThisLogin(user?.uid);
    setTelegramPopupOpen(false);
  };

  // Load tutorial config and per-user completion status from DB
  useEffect(() => {
    if (!user?.uid) {
      setUserTutorialStatus(null);
      setTutorialOpen(false);
      tutorialAutoStartedForUidRef.current = null;
      return;
    }

    let active = true;
    const loadTutorialState = async () => {
      const [cfg, status] = await Promise.all([
        fetchTutorialConfig(),
        fetchUserTutorialStatus(),
      ]);
      if (!active) return;
      setTutorialConfig(cfg);
      setUserTutorialStatus(status);
    };

    void loadTutorialState();
    const onConfigUpdated = () => {
      void fetchTutorialConfig().then((cfg) => {
        if (active) setTutorialConfig(cfg);
      });
    };
    window.addEventListener('vault:tutorial-config-updated', onConfigUpdated);
    return () => {
      active = false;
      window.removeEventListener('vault:tutorial-config-updated', onConfigUpdated);
    };
  }, [user?.uid]);

  // Automatically start interactive tutorial on first login after dashboard & popups settle
  useEffect(() => {
    if (!user?.uid) return;
    if (!tutorialConfig?.enabled) return;
    if (!userTutorialStatus || userTutorialStatus.completed) return;
    if (checkingTelegramPopup || telegramPopupOpen) return;
    if (tutorialOpen) return;
    if (tutorialAutoStartedForUidRef.current === user.uid) return;
    if (location.pathname !== '/dashboard' && location.pathname !== '/dashboard/') return;

    const timer = window.setTimeout(() => {
      tutorialAutoStartedForUidRef.current = user.uid;
      setTutorialMode('auto');
      setTutorialOpen(true);
    }, 650);

    return () => window.clearTimeout(timer);
  }, [
    user?.uid,
    tutorialConfig?.enabled,
    userTutorialStatus,
    checkingTelegramPopup,
    telegramPopupOpen,
    tutorialOpen,
    location.pathname,
  ]);

  // Listen for Help -> Website Guide replay trigger
  useEffect(() => {
    let replayTimer: number | undefined;
    const handleStartGuide = async () => {
      if (tutorialOpen) return;
      const latestCfg = await fetchTutorialConfig();
      setTutorialConfig(latestCfg);
      if (latestCfg.steps.length === 0) return;

      const onOverview =
        location.pathname === '/dashboard' || location.pathname === '/dashboard/';
      if (!onOverview) {
        navigate('/dashboard');
        replayTimer = window.setTimeout(() => {
          setTutorialMode('replay');
          setTutorialOpen(true);
        }, 380);
      } else {
        setTutorialMode('replay');
        setTutorialOpen(true);
      }
    };

    window.addEventListener('vault:start-website-guide', handleStartGuide);
    return () => {
      window.removeEventListener('vault:start-website-guide', handleStartGuide);
      if (replayTimer) window.clearTimeout(replayTimer);
    };
  }, [tutorialOpen, location.pathname, navigate]);

  const handleTutorialComplete = useCallback(() => {
    setTutorialOpen(false);
    if (tutorialMode === 'auto' || !userTutorialStatus?.completed) {
      setUserTutorialStatus((prev) => ({
        completed: true,
        skipped: false,
        completedAt: prev?.completedAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }));
      void markUserTutorialDone('complete');
    }
  }, [tutorialMode, userTutorialStatus?.completed]);

  const handleTutorialSkip = useCallback(() => {
    setTutorialOpen(false);
    if (tutorialMode === 'auto' || !userTutorialStatus?.completed) {
      setUserTutorialStatus((prev) => ({
        completed: true,
        skipped: true,
        completedAt: prev?.completedAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }));
      void markUserTutorialDone('skip');
    }
  }, [tutorialMode, userTutorialStatus?.completed]);

  // Auto-expand submenu containing active route
  useEffect(() => {
    for (const grp of NAV_GROUPS) {
      if (grp.children?.some((c) => location.pathname.startsWith(c.to))) {
        setExpandedGroups((prev) => (prev[grp.id] ? prev : { ...prev, [grp.id]: true }));
      }
    }
  }, [location.pathname]);

  const toggleCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('vp_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleGroup = (groupId: string) => {
    if (sidebarCollapsed) {
      setSidebarCollapsed(false);
      setExpandedGroups((prev) => ({ ...prev, [groupId]: true }));
      return;
    }
    setExpandedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const isAdmin =
    user?.email?.toLowerCase() === 'vinayaksharmaji43@gmail.com' ||
    userProfile?.role === 'admin' ||
    userProfile?.role === 'super_admin' ||
    userProfile?.role === 'support';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const sidebarChannelUrl = normalizeTelegramLink(siteConfig?.telegramChannelUrl);
  const sidebarSupportRaw = getEffectiveSupportTelegram(siteConfig);
  const sidebarSupportUrl = normalizeTelegramLink(sidebarSupportRaw);
  const sidebarSupportLabel = formatTelegramDisplay(sidebarSupportRaw) || sidebarSupportRaw;

  const currentNav = useMemo(
    () =>
      FLAT_NAV_ITEMS.find((item) =>
        item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
      ) || FLAT_NAV_ITEMS[0],
    [location.pathname]
  );

  const renderSidebarNavigation = (compact: boolean, onItemClick?: () => void) => (
    <nav className="flex-1 px-2.5 py-4 space-y-1.5 overflow-y-auto">
      {NAV_GROUPS.map((group) => {
        if (!group.children && group.to) {
          return (
            <NavLink
              key={group.id}
              to={group.to}
              end={group.end}
              onClick={(e) => {
                spawnSidebarRipple(e);
                onItemClick?.();
              }}
              title={compact ? group.label : undefined}
              className={({ isActive }) =>
                `sidebar-nav-item relative flex items-center ${
                  compact ? 'justify-center px-2.5' : 'gap-3 px-3.5'
                } py-2.5 rounded-xl text-sm font-medium ${
                  isActive
                    ? 'bg-gradient-to-r from-blue-600/90 via-indigo-600/85 to-cyan-600/80 text-white shadow-lg shadow-blue-600/20 border border-blue-400/30'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900/90 border border-transparent hover:border-cyan-500/25'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && !compact && (
                    <span className="relative z-10 absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-cyan-300" />
                  )}
                  <span
                    aria-hidden="true"
                    className="sidebar-nav-icon relative z-10 text-base leading-none shrink-0 select-none"
                  >
                    {group.emoji}
                  </span>
                  {!compact && (
                    <span className="sidebar-nav-label relative z-10 flex-1 truncate">
                      {group.label}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        }

        const isGroupActive = Boolean(
          group.children?.some((c) => location.pathname.startsWith(c.to))
        );
        const isExpanded = !compact && Boolean(expandedGroups[group.id]);

        return (
          <div key={group.id} className="space-y-1">
            <button
              type="button"
              onClick={(e) => {
                spawnSidebarRipple(e);
                toggleGroup(group.id);
              }}
              title={compact ? group.label : undefined}
              className={`sidebar-nav-item w-full flex items-center ${
                compact ? 'justify-center px-2.5' : 'justify-between px-3.5'
              } py-2.5 rounded-xl text-xs font-semibold uppercase tracking-wider cursor-pointer ${
                isGroupActive
                  ? 'text-blue-300 bg-blue-500/10 border border-blue-500/20'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/70 border border-transparent hover:border-cyan-500/20'
              }`}
            >
              <span className="relative z-10 flex items-center gap-3 min-w-0">
                <span
                  aria-hidden="true"
                  className="sidebar-nav-icon text-sm leading-none shrink-0 select-none"
                >
                  {group.emoji}
                </span>
                {!compact && <span className="sidebar-nav-label truncate">{group.label}</span>}
              </span>
              {!compact && (
                <ChevronDown
                  className={`relative z-10 w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                    isExpanded ? 'rotate-180 text-blue-300' : 'text-slate-500'
                  }`}
                />
              )}
            </button>

            {isExpanded && group.children && (
              <div className="pl-3 space-y-1 border-l border-slate-800/80 ml-4 animate-fade-in">
                {group.children.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    data-tour={item.to === '/dashboard/new-order' ? 'new-order' : undefined}
                    onClick={(e) => {
                      spawnSidebarRipple(e);
                      onItemClick?.();
                    }}
                    className={({ isActive }) =>
                      `sidebar-nav-item relative flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium ${
                        isActive
                          ? 'bg-gradient-to-r from-blue-600/85 to-indigo-600/80 text-white shadow-md shadow-blue-600/20 border border-blue-400/30'
                          : 'text-slate-400 hover:text-white hover:bg-slate-900/80 border border-transparent hover:border-cyan-500/25'
                      }`
                    }
                  >
                    <span
                      aria-hidden="true"
                      className="sidebar-nav-icon relative z-10 text-sm leading-none shrink-0 select-none"
                    >
                      {item.emoji}
                    </span>
                    <span className="sidebar-nav-label relative z-10 truncate">{item.label}</span>
                  </NavLink>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 flex overflow-x-hidden">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 bg-slate-950/95 backdrop-blur-xl border-r border-slate-800/80 z-30 transition-all duration-300 ${
          sidebarCollapsed ? 'lg:w-20' : 'lg:w-64'
        }`}
      >
        {/* Brand + Collapse Toggle */}
        <div className="h-16 px-3.5 flex items-center justify-between border-b border-slate-800/80">
          <Link
            to="/dashboard"
            className={`flex items-center gap-2.5 min-w-0 ${
              sidebarCollapsed ? 'mx-auto' : ''
            }`}
          >
            <VaultBrandIcon className="w-9 h-9" />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span className="text-base font-extrabold tracking-tight text-white block truncate">
                  VAULT <span className="text-blue-400">PANEL</span>
                </span>
                <span className="block text-[10px] text-slate-400 uppercase tracking-wider -mt-1">
                  SaaS Dashboard
                </span>
              </div>
            )}
          </Link>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleCollapsed}
              title="Collapse sidebar"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 transition-colors cursor-pointer"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {sidebarCollapsed && (
          <div className="px-2 pt-3 flex justify-center">
            <button
              type="button"
              onClick={toggleCollapsed}
              title="Expand sidebar"
              className="p-2 rounded-xl bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}

        {renderSidebarNavigation(sidebarCollapsed)}

        {/* Bottom Actions */}
        <div className="p-2.5 border-t border-slate-800/80 space-y-1.5">
          {!sidebarCollapsed && (sidebarChannelUrl || sidebarSupportRaw) && (
            <div className="space-y-1 pb-1">
              {sidebarChannelUrl && (
                <a
                  href={sidebarChannelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-semibold text-sky-200 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 transition-colors"
                >
                  <span className="flex items-center gap-2 truncate">
                    <span aria-hidden="true" className="text-sm leading-none shrink-0 select-none">
                      ✈️
                    </span>
                    <span className="truncate">Telegram Channel</span>
                  </span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              )}
              {sidebarSupportRaw && (
                sidebarSupportUrl ? (
                  <a
                    href={sidebarSupportUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-semibold text-cyan-200 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/25 transition-colors"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span aria-hidden="true" className="text-sm leading-none shrink-0 select-none">
                        💬
                      </span>
                      <span className="truncate">Support: {sidebarSupportLabel}</span>
                    </span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ) : (
                  <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold text-cyan-200 bg-cyan-500/10 border border-cyan-500/25 truncate">
                    <span aria-hidden="true" className="text-sm leading-none shrink-0 select-none">
                      💬
                    </span>
                    <span className="truncate">Support: {sidebarSupportLabel}</span>
                  </div>
                )
              )}
            </div>
          )}
          {isAdmin && (
            <Link
              to="/admin"
              title="Admin Panel"
              onClick={spawnSidebarRipple}
              className={`sidebar-nav-item flex items-center ${
                sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3.5'
              } py-2 rounded-xl text-xs font-bold text-blue-200 bg-blue-500/15 hover:bg-blue-500/25 border border-blue-400/30`}
            >
              <div className="relative z-10 flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="sidebar-nav-icon text-sm leading-none shrink-0 select-none"
                >
                  🛡️
                </span>
                {!sidebarCollapsed && <span className="sidebar-nav-label">Admin Panel</span>}
              </div>
              {!sidebarCollapsed && <ExternalLink className="relative z-10 w-3.5 h-3.5" />}
            </Link>
          )}
          {!sidebarCollapsed && (
            <Link
              to="/"
              onClick={spawnSidebarRipple}
              className="sidebar-nav-item flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-900 border border-transparent hover:border-cyan-500/20"
            >
              <span className="relative z-10 flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="sidebar-nav-icon text-sm leading-none shrink-0 select-none"
                >
                  🌐
                </span>
                <span className="sidebar-nav-label">Public Website</span>
              </span>
              <ExternalLink className="relative z-10 w-3.5 h-3.5" />
            </Link>
          )}
          <button
            type="button"
            onClick={(e) => {
              spawnSidebarRipple(e);
              void handleLogout();
            }}
            title="Logout"
            className={`sidebar-nav-item w-full flex items-center ${
              sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3.5'
            } py-2.5 rounded-xl text-sm font-semibold text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 cursor-pointer`}
          >
            <span
              aria-hidden="true"
              className="sidebar-nav-icon relative z-10 text-sm leading-none shrink-0 select-none"
            >
              🚪
            </span>
            {!sidebarCollapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-300 ${
          sidebarCollapsed ? 'lg:pl-20' : 'lg:pl-64'
        }`}
      >
        {/* Top Announcement Slider */}
        <AnnouncementTopSlider
          onSelectAnnouncement={(ann) => setForcedAnnouncement(ann)}
        />

        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-16 bg-slate-950/85 backdrop-blur-xl border-b border-slate-800/80 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              ref={moreButtonRef}
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <Link
              to="/dashboard/services"
              className="lg:hidden shrink-0"
              aria-label="Vault Panel All Services"
            >
              <VaultBrandIcon className="w-8 h-8" />
            </Link>
            <h1 className="text-base sm:text-xl font-bold text-white truncate">
              {currentNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Global Search Trigger */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Global search"
              className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-blue-500/40 text-xs text-slate-400 hover:text-white transition-all cursor-pointer active:scale-95"
            >
              <Search className="w-4 h-4 text-blue-400 shrink-0" />
              <span className="hidden md:inline">Search services, orders...</span>
              <kbd className="hidden lg:inline-flex px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-400">
                Ctrl K
              </kbd>
            </button>

            <div className="flex items-center gap-1.5">
              <Link
                to="/dashboard/wallet"
                data-tour="wallet-balance"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-blue-500/30 text-xs font-bold text-white transition-all active:scale-95"
                title="Available Wallet Balance"
              >
                <Wallet className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="text-cyan-300 whitespace-nowrap">
                  {walletBalance === null
                    ? '₹...'
                    : formatCurrency(walletBalance, walletCurrency)}
                </span>
              </Link>

              <Link
                to="/dashboard/wallet?addFunds=true"
                className="btn-shimmer hidden sm:inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-xs font-bold text-white shadow-md shadow-blue-600/25 transition-all whitespace-nowrap active:scale-95"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Add Funds</span>
              </Link>
            </div>

            {isAdmin && (
              <Link
                to="/admin"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:brightness-110 text-white text-xs font-bold shadow-md shadow-blue-600/25 border border-blue-400/40 transition-all"
              >
                <Shield className="w-3.5 h-3.5 text-cyan-200" />
                <span>Admin</span>
              </Link>
            )}

            {/* Interactive Notification Center */}
            <NotificationCenter
              userId={user?.uid}
              orders={orders}
              transactions={transactions}
            />

            <Link
              to="/dashboard/profile"
              data-tour="user-profile"
              className="flex items-center gap-2 px-2 sm:px-2.5 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-800 transition-colors"
            >
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User'}
                  className="w-7 h-7 rounded-full border border-blue-400"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center text-xs font-bold">
                  {(user?.displayName || user?.email || 'U')[0].toUpperCase()}
                </div>
              )}
              <div className="hidden xl:block text-left">
                <div className="text-xs font-semibold text-white max-w-[130px] truncate">
                  {user?.displayName || 'User'}
                </div>
                <div className="text-[10px] text-slate-400 max-w-[130px] truncate">
                  {user?.email}
                </div>
              </div>
            </Link>
          </div>
        </header>

        {/* Page Content with smooth transition + bottom safe-area spacing for MobileBottomNav */}
        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-8 max-w-7xl w-full mx-auto min-w-0">
          <div key={location.pathname} className="animate-page-enter">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation (4 main tabs: Home, All Service, Add Fund, My Order) */}
      <MobileBottomNav />

      {/* Mobile Right-Side Animated More Drawer */}
      <MobileMoreDrawer
        isOpen={moreOpen}
        onClose={() => setMoreOpen(false)}
        user={user}
        walletBalance={walletBalance}
        walletCurrency={walletCurrency}
        isAdmin={isAdmin}
        onLogout={handleLogout}
        returnFocusRef={moreButtonRef}
        siteConfig={siteConfig}
      />

      {/* Global Search Modal */}
      <GlobalSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        orders={orders}
      />

      {/* Login-First Telegram Channel & Admin Popup */}
      <TelegramChannelPopupModal
        isOpen={telegramPopupOpen}
        config={siteConfig}
        onSkip={handleSkipTelegramPopup}
      />

      {/* Announcement Popup Modal */}
      <AnnouncementPopupModal
        forcedAnnouncement={forcedAnnouncement}
        onCloseForced={() => setForcedAnnouncement(null)}
        deferAutoPopups={checkingTelegramPopup || telegramPopupOpen || tutorialOpen}
        loginAnnouncementMode
        onAfterDismissToServices={() => {
          if (!location.pathname.startsWith('/dashboard/services')) {
            navigate('/dashboard/services');
          }
        }}
      />

      {/* Interactive Website Onboarding & Guide */}
      <WebsiteTutorial
        isOpen={tutorialOpen}
        steps={tutorialConfig?.steps || []}
        onComplete={handleTutorialComplete}
        onSkip={handleTutorialSkip}
      />
    </div>
  );
};
