import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Wallet,
  Layers,
  ClipboardList,
  LifeBuoy,
  Search,
  X,
  ArrowRight,
  ArrowUpRight,
  Sparkles,
  AlertCircle,
  Megaphone,
  Star,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  MessageCircle,
  ChevronDown,
  ExternalLink,
  Plus,
  Compass,
} from 'lucide-react';
import { triggerWebsiteGuideReplay } from '../../lib/tutorialApi';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, getOrderStatusBadge } from '../../lib/formatters';
import { fetchUserWalletAndTransactions } from '../../lib/walletApi';
import { fetchActiveAnnouncements } from '../../lib/announcementApi';
import {
  fetchApprovedServices,
  getCachedApprovedServices,
} from '../../lib/servicesManager';
import {
  fetchSitePlatformConfig,
  formatTelegramDisplay,
  getEffectiveSupportTelegram,
  normalizeTelegramLink,
  type SitePlatformConfig,
} from '../../lib/siteConfigApi';
import { PlatformLogo } from '../../components/PlatformLogo';
import { AnnouncementPopupModal } from '../../components/AnnouncementPopupModal';
import { getBadgePillStyle } from '../../components/AnnouncementTopSlider';
import { TableSkeleton } from '../../components/dashboard/LoadingSkeleton';
import type { OrderDoc, ServiceDoc } from '../../types/dashboard';
import type { SiteAnnouncement } from '../../lib/announcementEngine';

const PRIORITY_CATEGORIES = ['Instagram', 'YouTube', 'Telegram', 'Facebook'];

const OVERVIEW_FAQS = [
  {
    q: 'How do I place a new order?',
    a: 'Add funds to your wallet via UPI, pick a service from All Services or search above, enter your link and quantity, and confirm.',
  },
  {
    q: 'How do UPI wallet top-ups work?',
    a: 'Open Add Fund, scan the QR or generate an invoice, and verify your payment UTR for fast wallet balance credit.',
  },
  {
    q: 'Where can I track my order progress?',
    a: 'Your latest orders appear right below, and full real-time status details are always available in My Order.',
  },
];

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export const OverviewPage: React.FC = () => {
  const { user, userProfile } = useAuth();
  const navigate = useNavigate();

  const [loadingOrders, setLoadingOrders] = useState(true);
  const [loadingServices, setLoadingServices] = useState(() => !getCachedApprovedServices());
  const [error, setError] = useState<string | null>(null);

  const [currency, setCurrency] = useState('INR');
  const [orders, setOrders] = useState<OrderDoc[]>([]);
  const [services, setServices] = useState<ServiceDoc[]>(
    () => getCachedApprovedServices() || []
  );
  const [announcements, setAnnouncements] = useState<SiteAnnouncement[]>([]);
  const [selectedAnnouncement, setSelectedAnnouncement] =
    useState<SiteAnnouncement | null>(null);
  const [siteConfig, setSiteConfig] = useState<SitePlatformConfig | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [faqOpen, setFaqOpen] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const categoriesScrollRef = useRef<HTMLDivElement>(null);
  const categoriesScrollAccRef = useRef(0);
  const categoriesDraggingRef = useRef(false);
  const categoriesManualPauseUntilRef = useRef(0);
  const featuredScrollRef = useRef<HTMLDivElement>(null);

  const loadOverviewData = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const [walletData, annData, cfgData] = await Promise.all([
        fetchUserWalletAndTransactions(user.uid),
        fetchActiveAnnouncements({ userId: user.uid }).catch(() => ({
          announcements: [] as SiteAnnouncement[],
          dismissedMap: {},
        })),
        fetchSitePlatformConfig().catch(() => null),
      ]);
      setCurrency(walletData.wallet.currency || 'INR');
      setOrders(walletData.orders || []);
      setAnnouncements(annData.announcements || []);
      if (cfgData) setSiteConfig(cfgData);
    } catch (err) {
      setError((err as Error)?.message || 'Failed to load dashboard data.');
    } finally {
      setLoadingOrders(false);
    }
  }, [user]);

  const loadServices = useCallback(async (forceRefresh = false) => {
    if (!getCachedApprovedServices() || forceRefresh) {
      setLoadingServices(true);
    }
    try {
      const list = await fetchApprovedServices({ forceRefresh });
      setServices(list);
    } catch {
      // Keep cached services if available
    } finally {
      setLoadingServices(false);
    }
  }, []);

  useEffect(() => {
    setLoadingOrders(true);
    void loadOverviewData();
    void loadServices(false);

    const handleSync = () => void loadOverviewData();
    const handleFeaturedSync = () => void loadServices(true);

    window.addEventListener('vault:wallet-updated', handleSync);
    window.addEventListener('vault:announcements-updated', handleSync);
    window.addEventListener('vault:site-config-updated', handleSync);
    window.addEventListener('vault:featured-services-updated', handleFeaturedSync);
    window.addEventListener('focus', handleSync);

    return () => {
      window.removeEventListener('vault:wallet-updated', handleSync);
      window.removeEventListener('vault:announcements-updated', handleSync);
      window.removeEventListener('vault:site-config-updated', handleSync);
      window.removeEventListener('vault:featured-services-updated', handleFeaturedSync);
      window.removeEventListener('focus', handleSync);
    };
  }, [loadOverviewData, loadServices]);

  // 1. Dynamic Popular Categories (Instagram, YouTube, Telegram, Facebook first, then others)
  const popularCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of services) {
      const cat = (s.category || '').trim();
      if (!cat) continue;
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    const entries = Array.from(counts.entries()).map(([name, count]) => ({
      name,
      count,
    }));

    return entries.sort((a, b) => {
      const idxA = PRIORITY_CATEGORIES.findIndex(
        (p) => p.toLowerCase() === a.name.toLowerCase()
      );
      const idxB = PRIORITY_CATEGORIES.findIndex(
        (p) => p.toLowerCase() === b.name.toLowerCase()
      );
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return b.count - a.count || a.name.localeCompare(b.name);
    });
  }, [services]);

  const marqueeCategories = useMemo(
    () =>
      popularCategories.length > 1
        ? [...popularCategories, ...popularCategories]
        : popularCategories,
    [popularCategories]
  );

  // Continuous non-stop smooth auto-slide for Popular Categories
  useEffect(() => {
    if (popularCategories.length <= 1) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    const SPEED_PX_PER_SEC = 44;

    const tick = (now: number) => {
      const dt = Math.min(64, Math.max(0, now - lastTime));
      lastTime = now;

      const el = categoriesScrollRef.current;
      if (
        el &&
        !categoriesDraggingRef.current &&
        now >= categoriesManualPauseUntilRef.current &&
        el.scrollWidth > el.clientWidth + 4
      ) {
        const halfWidth = el.scrollWidth / 2;
        categoriesScrollAccRef.current += (SPEED_PX_PER_SEC * dt) / 1000;
        if (categoriesScrollAccRef.current >= 1) {
          const step = Math.trunc(categoriesScrollAccRef.current);
          categoriesScrollAccRef.current -= step;
          el.scrollLeft += step;
          if (el.scrollLeft >= halfWidth) {
            el.scrollLeft -= halfWidth;
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [popularCategories.length]);

  const scrollCategories = (direction: 'left' | 'right') => {
    const el = categoriesScrollRef.current;
    if (!el) return;
    categoriesManualPauseUntilRef.current = performance.now() + 550;
    const halfWidth = el.scrollWidth / 2;
    if (direction === 'left' && el.scrollLeft <= 12 && halfWidth > 0) {
      el.scrollLeft += halfWidth;
    }
    el.scrollBy({ left: direction === 'left' ? -280 : 280, behavior: 'smooth' });
  };

  // 2. Admin-marked Featured Services ONLY (never hardcoded)
  const featuredServices = useMemo(
    () => services.filter((s) => Boolean(s.featured)),
    [services]
  );

  // 3. Global Service Search across name, ID, category, subCategory, description
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    return services
      .filter((s) => {
        const haystack = [
          s.name,
          s.id,
          s.externalServiceId || '',
          s.category,
          s.subCategory || '',
          s.description || '',
        ]
          .join(' ')
          .toLowerCase();
        return tokens.every((tok) => haystack.includes(tok));
      })
      .slice(0, 8);
  }, [services, searchQuery]);

  // 4. Latest 3 orders
  const recentOrders = useMemo(() => orders.slice(0, 3), [orders]);

  // 5. Latest active announcement
  const latestAnnouncement = announcements[0] || null;
  const announcementBadge = latestAnnouncement
    ? getBadgePillStyle(latestAnnouncement.badge)
    : null;

  // 6. Existing Support configuration
  const supportRaw = getEffectiveSupportTelegram(siteConfig);
  const supportUrl = normalizeTelegramLink(supportRaw);
  const supportDisplay = formatTelegramDisplay(supportRaw) || supportRaw;

  const displayName =
    user?.displayName || userProfile?.displayName || 'Valued Member';

  const scrollContainer = (
    ref: React.RefObject<HTMLDivElement | null>,
    direction: 'left' | 'right'
  ) => {
    if (!ref.current) return;
    const offset = direction === 'left' ? -280 : 280;
    ref.current.scrollBy({ left: offset, behavior: 'smooth' });
  };

  const quickActions = [
    {
      tourId: 'all-services',
      title: 'All Services',
      description: 'Browse full SMM catalog',
      to: '/dashboard/services',
      icon: Layers,
      borderGlow: 'hover:border-cyan-400/50',
      iconWrap: 'from-cyan-500/20 to-blue-600/20 border-cyan-400/35 text-cyan-300',
    },
    {
      tourId: 'add-funds',
      title: 'Add Funds',
      description: 'Instant UPI wallet top-up',
      to: '/dashboard/wallet?addFunds=true',
      icon: Wallet,
      borderGlow: 'hover:border-purple-400/50',
      iconWrap: 'from-purple-500/20 to-indigo-600/20 border-purple-400/35 text-purple-300',
    },
    {
      tourId: 'my-orders',
      title: 'My Orders',
      description: 'Track active & completed',
      to: '/dashboard/orders',
      icon: ClipboardList,
      borderGlow: 'hover:border-blue-400/50',
      iconWrap: 'from-blue-500/20 to-indigo-600/20 border-blue-400/35 text-blue-300',
    },
    {
      tourId: 'support-quick',
      title: 'Support',
      description: '24/7 ticket & chat help',
      to: '/dashboard/support',
      icon: LifeBuoy,
      borderGlow: 'hover:border-emerald-400/50',
      iconWrap: 'from-emerald-500/20 to-cyan-600/20 border-emerald-400/35 text-emerald-300',
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Welcome Hero */}
      <section className="relative overflow-hidden rounded-3xl p-[1px] bg-gradient-to-br from-cyan-500/35 via-indigo-500/25 to-purple-500/35 shadow-xl shadow-blue-950/30">
        <div className="relative overflow-hidden rounded-[23px] bg-gradient-to-br from-[#071128] via-[#0a1533] to-[#130d2e] p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          {/* Lightweight CSS Ambient Gradients */}
          <div className="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full bg-cyan-500/15 blur-3xl animate-aurora" />
          <div className="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-purple-600/15 blur-3xl animate-aurora" />

          <div className="relative flex items-center gap-4 min-w-0">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={displayName}
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border-2 border-cyan-400/75 shadow-lg shadow-cyan-500/20 object-cover shrink-0"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 border border-cyan-400/40 flex items-center justify-center text-2xl font-extrabold text-white shrink-0 shadow-lg">
                {(displayName || user?.email || 'U')[0].toUpperCase()}
              </div>
            )}

            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-[11px] font-bold text-cyan-300 mb-1.5">
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>{getTimeGreeting()}</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight truncate">
                Welcome back, {displayName}
              </h2>
              <p className="text-xs sm:text-sm font-semibold bg-gradient-to-r from-cyan-300 via-blue-200 to-purple-300 bg-clip-text text-transparent mt-0.5">
                Your Growth. Your Control.
              </p>
            </div>
          </div>

          <div className="relative flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to="/dashboard/wallet?addFunds=true"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950/75 hover:bg-slate-900 border border-purple-400/35 text-xs sm:text-sm font-semibold text-purple-200 hover:text-white transition-all active:scale-[0.98]"
            >
              <Plus className="w-4 h-4 text-purple-300" />
              <span>Add Funds</span>
            </Link>
            <Link
              to="/dashboard/services"
              className="btn-shimmer inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:brightness-110 text-xs sm:text-sm font-bold text-white shadow-lg shadow-blue-600/30 transition-all active:scale-[0.98]"
            >
              <Layers className="w-4 h-4" />
              <span>All Services</span>
            </Link>
          </div>
        </div>
      </section>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 3. Global Service Search */}
      <section className="relative" data-tour="quick-search">
        <div className="rounded-2xl bg-slate-900/80 backdrop-blur-xl border border-slate-800 focus-within:border-cyan-400/60 focus-within:shadow-[0_0_24px_-6px_rgba(34,211,238,0.35)] transition-all">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 sm:w-5 sm:h-5 text-cyan-400 absolute left-4 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search services by name, ID, platform, or keyword..."
              aria-label="Search services"
              className="w-full pl-11 sm:pl-12 pr-10 py-3.5 sm:py-4 bg-transparent text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear service search"
                className="absolute right-3.5 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Dynamic Search Results Dropdown */}
        {searchQuery.trim() && (
          <div className="mt-2 rounded-2xl bg-slate-950/95 backdrop-blur-xl border border-cyan-500/30 shadow-2xl overflow-hidden">
            {loadingServices && services.length === 0 ? (
              <div className="p-4 space-y-2.5">
                <div className="h-10 rounded-xl skeleton-shimmer" />
                <div className="h-10 rounded-xl skeleton-shimmer" />
              </div>
            ) : searchResults.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs sm:text-sm font-semibold text-slate-300">
                  No matching services found for &ldquo;{searchQuery.trim()}&rdquo;
                </p>
                <Link
                  to="/dashboard/services"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-400 hover:text-cyan-300"
                >
                  <span>Browse all services</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {searchResults.map((svc) => (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() =>
                      navigate(`/dashboard/new-order?serviceId=${encodeURIComponent(svc.id)}`)
                    }
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-900/90 transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <PlatformLogo platform={svc.category} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-white group-hover:text-cyan-300 truncate">
                          {svc.name}
                        </div>
                        <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                          <span>{svc.category}</span>
                          {svc.externalServiceId && (
                            <span className="font-mono text-slate-500">
                              ID: {svc.externalServiceId}
                            </span>
                          )}
                          <span>
                            Min {svc.minQuantity.toLocaleString()} • Max{' '}
                            {svc.maxQuantity.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="text-xs font-bold text-cyan-300 whitespace-nowrap">
                        {formatCurrency(svc.pricePer1000, currency)}/1K
                      </span>
                      <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-300 group-hover:translate-x-0.5 transition-all" />
                    </div>
                  </button>
                ))}
                <div className="px-4 py-2.5 bg-slate-900/60 flex items-center justify-between text-xs">
                  <span className="text-slate-400">
                    Showing top {searchResults.length} match{searchResults.length === 1 ? '' : 'es'}
                  </span>
                  <Link
                    to="/dashboard/services"
                    className="font-semibold text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1"
                  >
                    <span>Open Full Catalog</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. Interactive Quick Actions (4 cards) */}
      <section>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.title}
                to={action.to}
                data-tour={action.tourId}
                className={`group rounded-2xl bg-slate-900/70 backdrop-blur-md border border-slate-800/90 ${action.borderGlow} p-4 sm:p-5 transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.98] flex flex-col justify-between shadow-sm`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div
                    className={`w-11 h-11 rounded-2xl bg-gradient-to-br border ring-1 ring-inset ring-white/10 shadow-md flex items-center justify-center ${action.iconWrap}`}
                  >
                    <Icon className="w-5 h-5" strokeWidth={2.3} />
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white group-hover:text-cyan-200 transition-colors">
                    {action.title}
                  </div>
                  <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5 leading-snug">
                    {action.description}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 8. Dynamic Announcement Banner */}
      {latestAnnouncement && (
        <section className="relative overflow-hidden rounded-2xl p-[1px] bg-gradient-to-r from-blue-500/40 via-cyan-400/35 to-purple-500/40">
          <div className="rounded-[15px] bg-slate-950/95 backdrop-blur-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              {latestAnnouncement.imageUrl ? (
                <img
                  src={latestAnnouncement.imageUrl}
                  alt={latestAnnouncement.title}
                  className="w-12 h-12 rounded-xl object-cover border border-blue-400/30 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-blue-500/20 to-cyan-500/15 border border-blue-400/35 flex items-center justify-center text-cyan-300 shrink-0">
                  <Megaphone className="w-5 h-5" />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  {announcementBadge ? (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${announcementBadge.className}`}
                    >
                      {announcementBadge.label}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-blue-500/15 text-blue-300 border border-blue-400/30">
                      Announcement
                    </span>
                  )}
                  <h3 className="text-sm sm:text-base font-bold text-white truncate">
                    {latestAnnouncement.title}
                  </h3>
                </div>
                <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                  {latestAnnouncement.message}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              {latestAnnouncement.ctaUrl &&
                latestAnnouncement.ctaText &&
                (latestAnnouncement.ctaUrl.startsWith('/') ? (
                  <Link
                    to={latestAnnouncement.ctaUrl}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap"
                  >
                    {latestAnnouncement.ctaText}
                  </Link>
                ) : (
                  <a
                    href={latestAnnouncement.ctaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap"
                  >
                    <span>{latestAnnouncement.ctaText}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}

              <button
                type="button"
                onClick={() => setSelectedAnnouncement(latestAnnouncement)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 hover:brightness-110 text-xs font-bold text-white shadow-md shadow-blue-600/25 transition-all cursor-pointer whitespace-nowrap"
              >
                <span>Read More</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 4. Popular Categories (Dynamic Horizontal Slider) */}
      <section className="space-y-3" data-tour="popular-categories">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-white">Popular Categories</h3>
            <p className="text-xs text-slate-400">Tap a platform to explore available services</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollCategories('left')}
              aria-label="Scroll categories left"
              className="hidden sm:inline-flex p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollCategories('right')}
              aria-label="Scroll categories right"
              className="hidden sm:inline-flex p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <Link
              to="/dashboard/services?view=categories"
              className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 ml-1"
            >
              View All
            </Link>
          </div>
        </div>

        {loadingServices && popularCategories.length === 0 ? (
          <div className="flex gap-3 overflow-hidden">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="min-w-[148px] h-[94px] rounded-2xl border border-slate-800 skeleton-shimmer shrink-0"
              />
            ))}
          </div>
        ) : popularCategories.length === 0 ? (
          <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-6 text-center text-xs text-slate-400">
            No service categories available right now.
          </div>
        ) : (
          <div
            ref={categoriesScrollRef}
            onPointerDown={() => {
              categoriesDraggingRef.current = true;
            }}
            onPointerUp={() => {
              categoriesDraggingRef.current = false;
            }}
            onPointerCancel={() => {
              categoriesDraggingRef.current = false;
            }}
            onTouchStart={() => {
              categoriesDraggingRef.current = true;
            }}
            onTouchEnd={() => {
              categoriesDraggingRef.current = false;
            }}
            className="flex gap-3 overflow-x-auto pb-2 scrollbar-none"
          >
            {marqueeCategories.map((cat, idx) => (
              <button
                key={`${cat.name}-${idx}`}
                type="button"
                aria-hidden={idx >= popularCategories.length ? true : undefined}
                tabIndex={idx >= popularCategories.length ? -1 : undefined}
                onClick={() =>
                  navigate(`/dashboard/services?category=${encodeURIComponent(cat.name)}`)
                }
                className="min-w-[148px] sm:min-w-[168px] shrink-0 rounded-2xl bg-slate-900/75 hover:bg-slate-900 border border-slate-800 hover:border-cyan-400/45 p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer group"
              >
                <div className="flex items-center justify-between mb-2.5">
                  <PlatformLogo platform={cat.name} size="md" />
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-600 group-hover:text-cyan-400 transition-colors" />
                </div>
                <div className="text-xs sm:text-sm font-bold text-white group-hover:text-cyan-200 truncate">
                  {cat.name}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {cat.count.toLocaleString()} service{cat.count === 1 ? '' : 's'}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 5. Featured Services (Admin-marked only, Horizontal Carousel) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white">Featured Services</h3>
              <p className="text-xs text-slate-400">Handpicked packages highlighted by Vault Panel</p>
            </div>
          </div>
          {featuredServices.length > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollContainer(featuredScrollRef, 'left')}
                aria-label="Scroll featured left"
                className="hidden sm:inline-flex p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollContainer(featuredScrollRef, 'right')}
                aria-label="Scroll featured right"
                className="hidden sm:inline-flex p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {loadingServices && services.length === 0 ? (
          <div className="flex gap-4 overflow-hidden">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="min-w-[270px] sm:min-w-[300px] h-[176px] rounded-2xl border border-slate-800 skeleton-shimmer shrink-0"
              />
            ))}
          </div>
        ) : featuredServices.length === 0 ? (
          <div className="rounded-2xl bg-slate-900/60 border border-slate-800/90 p-6 text-center space-y-2.5">
            <Star className="w-8 h-8 text-slate-600 mx-auto" />
            <div className="text-sm font-bold text-white">No Featured Services Yet</div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Featured services selected by the admin will appear here. Explore our complete service catalog anytime.
            </p>
            <Link
              to="/dashboard/services"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-cyan-300 transition-colors"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Explore All Services</span>
            </Link>
          </div>
        ) : (
          <div
            ref={featuredScrollRef}
            className="flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-none"
          >
            {featuredServices.map((svc, idx) => (
              <div
                key={svc.id}
                data-tour={idx === 0 ? 'service-details' : undefined}
                className="snap-start min-w-[268px] sm:min-w-[305px] max-w-[310px] shrink-0 rounded-2xl p-[1px] bg-gradient-to-br from-cyan-500/35 via-slate-800 to-purple-500/35 hover:from-cyan-400/60 hover:to-purple-400/60 transition-all"
              >
                <div className="h-full rounded-[15px] bg-slate-950/95 p-4 flex flex-col justify-between gap-3.5">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PlatformLogo platform={svc.category} size="md" />
                        <span className="text-xs font-bold text-slate-200 truncate">
                          {svc.category}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-400/35 shrink-0">
                        <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                        Featured
                      </span>
                    </div>

                    <h4 className="text-sm font-bold text-white line-clamp-2 leading-snug">
                      {svc.name}
                    </h4>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-800/80">
                      <div>
                        <span className="text-[10px] text-slate-400 block">Price / 1,000</span>
                        <span className="text-sm font-extrabold text-cyan-300">
                          {formatCurrency(svc.pricePer1000, currency)}
                        </span>
                      </div>
                      <div className="text-right font-mono text-[11px] text-slate-300">
                        <span className="text-[10px] text-slate-400 block font-sans">
                          Min – Max Qty
                        </span>
                        {svc.minQuantity.toLocaleString()} – {svc.maxQuantity.toLocaleString()}
                      </div>
                    </div>

                    <Link
                      to={`/dashboard/new-order?serviceId=${encodeURIComponent(svc.id)}`}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 hover:brightness-110 text-xs font-bold text-white shadow-md shadow-blue-600/20 transition-all"
                    >
                      <span>View Service</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 6. Recent Orders (Latest 3) */}
      <section className="space-y-3" data-tour="recent-orders">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-white">Recent Orders</h3>
            <p className="text-xs text-slate-400">Your latest three orders and live statuses</p>
          </div>
          <Link
            to="/dashboard/orders"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-cyan-300 transition-colors"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loadingOrders ? (
          <TableSkeleton rows={3} />
        ) : recentOrders.length === 0 ? (
          <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-8 text-center">
            <ClipboardList className="w-10 h-10 text-slate-600 mx-auto mb-3" />
            <h4 className="text-sm font-bold text-white mb-1">No orders placed yet</h4>
            <p className="text-xs text-slate-400 max-w-sm mx-auto mb-4">
              Browse available admin-approved services and place your first order when ready.
            </p>
            <Link
              to="/dashboard/services"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-xs font-bold text-white shadow-md"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Browse Services</span>
            </Link>
          </div>
        ) : (
          <div className="space-y-2.5">
            {recentOrders.map((order) => (
              <Link
                key={order.id}
                to="/dashboard/orders"
                className="block rounded-2xl bg-slate-900/70 hover:bg-slate-900 border border-slate-800/90 hover:border-blue-500/35 p-4 transition-all"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-cyan-300">
                        #{order.orderId}
                      </span>
                      <span className="text-xs sm:text-sm font-semibold text-white truncate">
                        {order.serviceName}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <span className="text-xs sm:text-sm font-bold text-slate-200">
                      {formatCurrency(order.totalAmount, currency)}
                    </span>
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getOrderStatusBadge(
                        order.status
                      )}`}
                    >
                      {order.status}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* 7. Help & Support */}
      <section
        className="rounded-2xl bg-slate-900/70 border border-slate-800/90 p-5 space-y-4"
        data-tour="support-help"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white">Help &amp; Support</h3>
            <p className="text-xs text-slate-400">
              Need assistance with an order or wallet top-up? We&apos;re here to help.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Link
            to="/dashboard/support"
            className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-950/75 hover:bg-slate-950 border border-slate-800 hover:border-cyan-400/40 transition-all group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
                <LifeBuoy className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-white">Support Center</div>
                <div className="text-[11px] text-slate-400 truncate">Open or track tickets</div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-300 shrink-0" />
          </Link>

          <button
            type="button"
            onClick={() => setFaqOpen((v) => !v)}
            aria-expanded={faqOpen}
            className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-950/75 hover:bg-slate-950 border border-slate-800 hover:border-purple-400/40 transition-all text-left cursor-pointer group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-purple-500/15 border border-purple-400/30 flex items-center justify-center text-purple-300 shrink-0">
                <HelpCircle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-white">
                  Frequently Asked Questions
                </div>
                <div className="text-[11px] text-slate-400 truncate">Quick answers</div>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-500 transition-transform shrink-0 ${
                faqOpen ? 'rotate-180 text-purple-300' : ''
              }`}
            />
          </button>

          {supportUrl ? (
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-950/75 hover:bg-slate-950 border border-slate-800 hover:border-blue-400/40 transition-all group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-400/30 flex items-center justify-center text-blue-300 shrink-0">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-white">Contact Support</div>
                  <div className="text-[11px] text-cyan-300 font-mono truncate">
                    {supportDisplay}
                  </div>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-slate-500 group-hover:text-blue-300 shrink-0" />
            </a>
          ) : (
            <Link
              to="/dashboard/support"
              className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-950/75 hover:bg-slate-950 border border-slate-800 hover:border-blue-400/40 transition-all group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-400/30 flex items-center justify-center text-blue-300 shrink-0">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-white">Contact Support</div>
                  <div className="text-[11px] text-slate-400 truncate">Message our team</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-blue-300 shrink-0" />
            </Link>
          )}

          <button
            type="button"
            onClick={() => triggerWebsiteGuideReplay()}
            className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-950/75 hover:bg-slate-950 border border-slate-800 hover:border-emerald-400/40 transition-all text-left cursor-pointer group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
                <Compass className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-white">Website Guide</div>
                <div className="text-[11px] text-slate-400 truncate">Interactive walkthrough</div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-emerald-300 shrink-0" />
          </button>
        </div>

        {/* Inline Expandable FAQ */}
        {faqOpen && (
          <div className="pt-2 space-y-2 border-t border-slate-800/80">
            {OVERVIEW_FAQS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={item.q}
                  className="rounded-xl bg-slate-950/70 border border-slate-800 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left text-xs font-semibold text-white cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-slate-400 transition-transform shrink-0 ${
                        isOpen ? 'rotate-180 text-cyan-300' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-3 text-xs text-slate-300 leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Separate Read More Announcement Modal (does not touch login popup state) */}
      <AnnouncementPopupModal
        forcedAnnouncement={selectedAnnouncement}
        onCloseForced={() => setSelectedAnnouncement(null)}
      />
    </div>
  );
};
