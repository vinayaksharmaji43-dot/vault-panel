import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  X,
  Wallet,
  ChevronRight,
  ExternalLink,
  Compass,
} from 'lucide-react';
import { triggerWebsiteGuideReplay } from '../../lib/tutorialApi';
import { formatCurrency } from '../../lib/formatters';
import {
  formatTelegramDisplay,
  getEffectiveSupportTelegram,
  normalizeTelegramLink,
  type SitePlatformConfig,
} from '../../lib/siteConfigApi';
import type { User } from '../../lib/firebase';

interface MobileMoreDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  walletBalance: number | null;
  walletCurrency: string;
  isAdmin: boolean;
  onLogout: () => Promise<void>;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
  siteConfig?: SitePlatformConfig | null;
}

interface DrawerNavItem {
  id: string;
  label: string;
  to: string;
  emoji: string;
  match: (pathname: string, search: string) => boolean;
}

interface DrawerSection {
  title: string;
  items: DrawerNavItem[];
}

const DRAWER_SECTIONS: DrawerSection[] = [
  {
    title: 'Services & Overview',
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        to: '/dashboard',
        emoji: '📊',
        match: (p) => p === '/dashboard' || p === '/dashboard/',
      },
      {
        id: 'all-services',
        label: 'All Services',
        to: '/dashboard/services',
        emoji: '✨',
        match: (p, s) =>
          p === '/dashboard/services' && !new URLSearchParams(s).get('view'),
      },
      {
        id: 'categories',
        label: 'Categories',
        to: '/dashboard/services?view=categories',
        emoji: '🗂️',
        match: (p, s) =>
          p === '/dashboard/services' &&
          new URLSearchParams(s).get('view') === 'categories',
      },
      {
        id: 'order-now',
        label: 'Order Now',
        to: '/dashboard/new-order',
        emoji: '🚀',
        match: (p) => p.startsWith('/dashboard/new-order'),
      },
    ],
  },
  {
    title: 'Orders & Billing',
    items: [
      {
        id: 'my-orders',
        label: 'My Orders',
        to: '/dashboard/orders',
        emoji: '📦',
        match: (p) => p.startsWith('/dashboard/orders'),
      },
      {
        id: 'add-funds',
        label: 'Add Funds',
        to: '/dashboard/wallet?addFunds=true',
        emoji: '💳',
        match: (p) => p.startsWith('/dashboard/wallet'),
      },
      {
        id: 'transaction-history',
        label: 'Transaction History',
        to: '/dashboard/transactions',
        emoji: '🧾',
        match: (p) => p.startsWith('/dashboard/transactions'),
      },
    ],
  },
  {
    title: 'Support & Updates',
    items: [
      {
        id: 'tickets-support',
        label: 'Tickets / Support',
        to: '/dashboard/support',
        emoji: '🎫',
        match: (p) => p.startsWith('/dashboard/support'),
      },
      {
        id: 'announcements',
        label: 'Announcements',
        to: '/dashboard/notifications',
        emoji: '📢',
        match: (p) => p.startsWith('/dashboard/notifications'),
      },
    ],
  },
  {
    title: 'Account',
    items: [
      {
        id: 'profile',
        label: 'Profile',
        to: '/dashboard/profile',
        emoji: '👤',
        match: (p) => p.startsWith('/dashboard/profile'),
      },
      {
        id: 'settings',
        label: 'Settings',
        to: '/dashboard/settings',
        emoji: '⚙️',
        match: (p) => p.startsWith('/dashboard/settings'),
      },
    ],
  },
];

export const MobileMoreDrawer: React.FC<MobileMoreDrawerProps> = ({
  isOpen,
  onClose,
  user,
  walletBalance,
  walletCurrency,
  isAdmin,
  onLogout,
  returnFocusRef,
  siteConfig,
}) => {
  const location = useLocation();
  const navigate = useNavigate();

  const [shouldRender, setShouldRender] = useState(isOpen);
  const [animateIn, setAnimateIn] = useState(false);

  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const pushedHistoryRef = useRef(false);
  const wasOpenRef = useRef(false);

  // Smooth mount + 260ms slide-in / slide-out lifecycle
  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
      const raf = requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setAnimateIn(true);
        });
      });
      return () => cancelAnimationFrame(raf);
    }

    setAnimateIn(false);
    const timer = window.setTimeout(() => {
      setShouldRender(false);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  // Body scroll lock while drawer is open
  useEffect(() => {
    if (!isOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isOpen]);

  // Focus management (focus close button on open, restore More button on close)
  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true;
      const focusTimer = window.setTimeout(() => {
        closeBtnRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(focusTimer);
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      returnFocusRef?.current?.focus();
    }
  }, [isOpen, returnFocusRef]);

  // Escape key & browser Back button handling
  useEffect(() => {
    if (!isOpen) return;

    if (!pushedHistoryRef.current) {
      try {
        window.history.pushState(
          { ...(window.history.state || {}), vpMoreDrawer: true },
          ''
        );
        pushedHistoryRef.current = true;
      } catch {
        // ignore history restrictions
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleExplicitClose();
      }
    };

    const handlePopState = () => {
      if (pushedHistoryRef.current) {
        pushedHistoryRef.current = false;
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('popstate', handlePopState);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleExplicitClose = () => {
    if (pushedHistoryRef.current) {
      pushedHistoryRef.current = false;
      window.history.back();
      return;
    }
    onClose();
  };

  const handleNavigate = (to: string) => {
    pushedHistoryRef.current = false;
    onClose();
    navigate(to);
  };

  const handleLogoutClick = async () => {
    pushedHistoryRef.current = false;
    onClose();
    await onLogout();
  };

  const tgChannelUrl = normalizeTelegramLink(siteConfig?.telegramChannelUrl);
  const tgSupportRaw = getEffectiveSupportTelegram(siteConfig);
  const tgSupportUrl = normalizeTelegramLink(tgSupportRaw);
  const tgSupportDisplay = formatTelegramDisplay(tgSupportRaw) || tgSupportRaw;

  if (!shouldRender) return null;

  return (
    <div
      id="mobile-more-drawer"
      role="dialog"
      aria-modal="true"
      aria-label="More navigation menu"
      className="lg:hidden fixed inset-0 z-50 flex justify-end"
    >
      {/* Subtle Blurred Overlay */}
      <div
        onClick={handleExplicitClose}
        aria-hidden="true"
        className={`fixed inset-0 bg-slate-950/75 backdrop-blur-sm transition-opacity duration-250 ${
          animateIn ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Full-Height Right-Side Drawer */}
      <aside
        className={`relative z-10 w-[86vw] max-w-sm h-full bg-gradient-to-b from-[#040a1a] via-[#07112b] to-[#020617] border-l border-blue-500/25 shadow-[-16px_0_50px_-15px_rgba(37,99,235,0.35)] flex flex-col transition-transform duration-250 ease-out pb-[env(safe-area-inset-bottom)] ${
          animateIn ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Top Profile Header & Close Button */}
        <div className="p-4 pt-[max(1rem,env(safe-area-inset-top))] border-b border-slate-800/90 bg-slate-950/60">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User'}
                  className="w-11 h-11 rounded-2xl border-2 border-blue-400/70 shadow-md shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 border border-blue-400/40 flex items-center justify-center text-base font-bold text-white shrink-0">
                  {(user?.displayName || user?.email || 'U')[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">
                  {user?.displayName || 'Vault Member'}
                </div>
                <div className="text-[11px] text-slate-400 truncate font-mono">
                  {user?.email || 'Signed in'}
                </div>
                <div className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-blue-500/15 border border-blue-400/30 text-[11px] font-bold text-cyan-300">
                  <Wallet className="w-3 h-3 text-blue-400" />
                  <span>
                    {walletBalance === null
                      ? '₹...'
                      : formatCurrency(walletBalance, walletCurrency)}
                  </span>
                </div>
              </div>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={handleExplicitClose}
              aria-label="Close navigation drawer"
              className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 hover:border-blue-400/40 flex items-center justify-center text-slate-300 hover:text-white transition-all active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Organized Navigation Sections */}
        <nav
          aria-label="Full mobile navigation"
          className="flex-1 overflow-y-auto px-3.5 py-4 space-y-5"
        >
          {DRAWER_SECTIONS.map((section) => (
            <div key={section.title} className="space-y-1.5">
              <div className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-blue-300/75">
                {section.title}
              </div>
              <div className="space-y-1">
                {section.items.map((item) => {
                  const active = item.match(location.pathname, location.search);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.to)}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left text-sm font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 cursor-pointer active:scale-[0.99] ${
                        active
                          ? 'bg-gradient-to-r from-blue-600/90 to-indigo-600/80 text-white shadow-md shadow-blue-600/20 border border-blue-400/35'
                          : 'text-slate-300 hover:text-white hover:bg-slate-900/80 border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          aria-hidden="true"
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-base leading-none select-none transition-colors ${
                            active
                              ? 'bg-white/15 shadow-inner'
                              : 'bg-slate-900/90 border border-slate-800/90'
                          }`}
                        >
                          {item.emoji}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      <ChevronRight
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-white/90' : 'text-slate-600'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Help: Website Guide Replay */}
          <div className="space-y-1.5">
            <div className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300/75">
              Help &amp; Onboarding
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                triggerWebsiteGuideReplay();
              }}
              className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left text-sm font-medium text-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 transition-all cursor-pointer active:scale-[0.99]"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">
                  <Compass className="w-4 h-4" />
                </span>
                <span className="truncate">Website Guide</span>
              </span>
              <ChevronRight className="w-4 h-4 shrink-0 text-emerald-300/70" />
            </button>
          </div>

          {(tgChannelUrl || tgSupportRaw) && (
            <div className="space-y-1.5">
              <div className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-sky-300/80">
                Telegram Community &amp; Support
              </div>
              {tgChannelUrl && (
                <a
                  href={tgChannelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onClose}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left text-sm font-medium text-sky-200 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 transition-all"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-400/30 flex items-center justify-center text-base leading-none shrink-0">
                      ✈️
                    </span>
                    <span className="truncate">Official Telegram Channel</span>
                  </span>
                  <ExternalLink className="w-4 h-4 text-sky-300 shrink-0" />
                </a>
              )}
              {tgSupportRaw && (
                tgSupportUrl ? (
                  <a
                    href={tgSupportUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={onClose}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left text-sm font-medium text-cyan-200 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/25 transition-all"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-cyan-500/20 border border-cyan-400/30 flex items-center justify-center text-base leading-none shrink-0">
                        💬
                      </span>
                      <span className="truncate">Support: {tgSupportDisplay}</span>
                    </span>
                    <ExternalLink className="w-4 h-4 text-cyan-300 shrink-0" />
                  </a>
                ) : (
                  <div className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-sm font-medium text-cyan-200 bg-cyan-500/10 border border-cyan-500/25">
                    <span className="w-8 h-8 rounded-lg bg-cyan-500/20 border border-cyan-400/30 flex items-center justify-center text-base leading-none shrink-0">
                      💬
                    </span>
                    <span className="truncate">Support: {tgSupportDisplay}</span>
                  </div>
                )
              )}
            </div>
          )}

          {isAdmin && (
            <div className="space-y-1.5">
              <div className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-blue-300/75">
                Administration
              </div>
              <button
                type="button"
                onClick={() => handleNavigate('/admin')}
                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left text-sm font-semibold text-blue-200 bg-blue-500/15 hover:bg-blue-500/25 border border-blue-400/30 transition-all cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="w-8 h-8 rounded-lg bg-blue-500/20 border border-blue-400/30 flex items-center justify-center text-base leading-none select-none"
                  >
                    🛡️
                  </span>
                  <span>Admin Panel</span>
                </span>
                <ChevronRight className="w-4 h-4 text-blue-300" />
              </button>
            </div>
          )}
        </nav>

        {/* Bottom Logout Action */}
        <div className="p-3.5 border-t border-slate-800/90 bg-slate-950/70">
          <button
            type="button"
            onClick={handleLogoutClick}
            className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-sm font-bold text-rose-400 hover:text-rose-300 transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer"
          >
            <span aria-hidden="true" className="text-base leading-none select-none">
              🚪
            </span>
            <span>Logout</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
