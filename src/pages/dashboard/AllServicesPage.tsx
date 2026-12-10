import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  Layers,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  RotateCcw,
  X,
  Server,
  Zap,
  Sparkles,
} from 'lucide-react';
import { formatCurrency } from '../../lib/formatters';
import { getServiceServerKey } from '../../lib/pricingCore';
import { CardsSkeleton } from '../../components/dashboard/LoadingSkeleton';
import { PlatformLogo } from '../../components/PlatformLogo';
import { fetchApprovedServices, getCachedApprovedServices } from '../../lib/servicesManager';
import type { ServiceDoc } from '../../types/dashboard';

const PAGE_SIZE = 24;

// Crisp top-right cracked-glass / frost-speckle corner overlay for Server 1–3 cards
const CORNER_FRACTURE_LINES: Array<[number, number, number, number, number, number]> = [
  // [x1, y1, x2, y2, strokeWidth, opacity]
  // Primary corner shatter web
  [239, 1, 208, 34, 0.8, 0.65],
  [236, 4, 192, 22, 0.7, 0.55],
  [239, 8, 218, 52, 0.75, 0.6],
  [233, 2, 226, 42, 0.55, 0.5],
  [226, 2, 174, 15, 0.65, 0.45],
  [238, 16, 198, 44, 0.6, 0.48],
  [239, 24, 210, 68, 0.55, 0.42],
  [222, 10, 238, 36, 0.5, 0.52],
  [214, 4, 236, 28, 0.5, 0.48],
  [202, 2, 230, 38, 0.45, 0.42],
  // Secondary criss-cross branches along top edge
  [208, 0, 188, 26, 0.5, 0.42],
  [192, 0, 206, 24, 0.45, 0.36],
  [176, 0, 164, 28, 0.5, 0.38],
  [168, 0, 182, 20, 0.4, 0.32],
  [152, 0, 138, 24, 0.45, 0.34],
  [142, 0, 158, 18, 0.38, 0.28],
  [124, 0, 112, 22, 0.45, 0.3],
  [114, 0, 128, 16, 0.35, 0.25],
  [96, 0, 86, 18, 0.4, 0.24],
  [72, 0, 64, 14, 0.35, 0.18],
  // Secondary branches along right edge
  [240, 34, 214, 50, 0.5, 0.42],
  [240, 46, 204, 38, 0.42, 0.36],
  [240, 58, 216, 76, 0.45, 0.34],
  [240, 70, 220, 64, 0.4, 0.3],
  [240, 86, 218, 102, 0.4, 0.26],
  [240, 104, 224, 118, 0.35, 0.2],
  // Fine inner cross-fractures
  [212, 18, 194, 42, 0.45, 0.38],
  [224, 24, 202, 56, 0.4, 0.35],
  [230, 14, 184, 34, 0.4, 0.32],
  [198, 12, 222, 48, 0.38, 0.34],
  [184, 8, 210, 36, 0.38, 0.3],
  [162, 6, 188, 28, 0.35, 0.24],
];

const CORNER_FROST_SPECKLES: Array<[number, number, number, number]> = [
  // [cx, cy, r, opacity]
  [232, 8, 0.9, 0.85], [226, 14, 0.75, 0.75], [235, 18, 0.8, 0.8],
  [220, 9, 0.7, 0.7], [228, 22, 0.65, 0.72], [214, 16, 0.8, 0.68],
  [234, 29, 0.7, 0.72], [222, 30, 0.6, 0.65], [208, 12, 0.65, 0.6],
  [216, 25, 0.55, 0.62], [204, 22, 0.7, 0.58], [229, 38, 0.65, 0.6],
  [218, 41, 0.55, 0.55], [198, 15, 0.6, 0.55], [192, 28, 0.55, 0.5],
  [236, 44, 0.6, 0.58], [224, 52, 0.55, 0.5], [210, 36, 0.5, 0.52],
  [186, 12, 0.6, 0.48], [178, 22, 0.55, 0.45], [200, 34, 0.5, 0.46],
  [232, 58, 0.55, 0.48], [220, 66, 0.5, 0.42], [212, 54, 0.45, 0.44],
  [170, 10, 0.55, 0.42], [162, 20, 0.5, 0.38], [188, 38, 0.45, 0.4],
  [196, 48, 0.5, 0.38], [228, 74, 0.5, 0.4], [236, 68, 0.45, 0.42],
  [152, 12, 0.5, 0.36], [144, 24, 0.45, 0.32], [174, 34, 0.45, 0.35],
  [214, 78, 0.45, 0.34], [226, 88, 0.45, 0.32], [235, 84, 0.4, 0.35],
  [132, 14, 0.45, 0.3], [122, 22, 0.4, 0.26], [158, 30, 0.4, 0.28],
  [182, 46, 0.45, 0.28], [202, 62, 0.4, 0.3], [222, 98, 0.4, 0.26],
  [108, 12, 0.45, 0.24], [94, 18, 0.4, 0.2], [138, 32, 0.4, 0.22],
  [168, 48, 0.4, 0.22], [190, 68, 0.4, 0.22], [232, 110, 0.4, 0.22],
  [80, 10, 0.4, 0.16], [118, 30, 0.35, 0.18], [150, 44, 0.35, 0.18],
  [208, 92, 0.35, 0.2], [228, 124, 0.35, 0.16],
];

const ServerCardCornerFrost: React.FC<{ idSuffix: string }> = ({ idSuffix }) => {
  const maskId = `corner-frost-mask-${idSuffix}`;
  const gradId = `corner-frost-grad-${idSuffix}`;
  const glowId = `corner-frost-glow-${idSuffix}`;

  return (
    <svg
      className="server-card-corner-frost"
      viewBox="0 0 240 160"
      preserveAspectRatio="xMaxYMin slice"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={gradId} cx="232" cy="8" r="185" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="white" stopOpacity="1" />
          <stop offset="45%" stopColor="white" stopOpacity="0.65" />
          <stop offset="80%" stopColor="white" stopOpacity="0.18" />
          <stop offset="100%" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <mask id={maskId}>
          <rect x="0" y="0" width="240" height="160" fill={`url(#${gradId})`} />
        </mask>
        <radialGradient id={glowId} cx="236" cy="4" r="90" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.18" />
          <stop offset="45%" stopColor="#e2e8f0" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>

      <g mask={`url(#${maskId})`}>
        {/* Subtle frosted corner sheen */}
        <rect x="0" y="0" width="240" height="160" fill={`url(#${glowId})`} />

        {/* Crisp top-right rim highlight */}
        <path
          d="M 110 0.75 L 225 0.75 Q 239.25 0.75 239.25 15 L 239.25 110"
          stroke="rgba(255,255,255,0.42)"
          strokeWidth="0.9"
        />

        {/* Cracked-glass / crystalline fracture lines */}
        {CORNER_FRACTURE_LINES.map(([x1, y1, x2, y2, sw, op], i) => (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="#f8fafc"
            strokeWidth={sw}
            strokeOpacity={op}
            strokeLinecap="round"
          />
        ))}

        {/* Frosted micro-dust speckles */}
        {CORNER_FROST_SPECKLES.map(([cx, cy, r, op], i) => (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r={r}
            fill="#f8fafc"
            fillOpacity={op}
          />
        ))}
      </g>
    </svg>
  );
};

export const AllServicesPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialCategoryParam = searchParams.get('category') || 'All';
  const initialCategoriesView = searchParams.get('view') === 'categories';
  const initialCached = getCachedApprovedServices();
  const [services, setServices] = useState<ServiceDoc[]>(initialCached || []);
  const [loading, setLoading] = useState(!initialCached);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(initialCategoryParam);
  const [selectedSubCategory, setSelectedSubCategory] = useState('All');
  const [selectedServer, setSelectedServer] = useState<
    'all' | 'server1' | 'server2' | 'server3'
  >('all');
  const [pressedServer, setPressedServer] = useState<'server1' | 'server2' | 'server3' | null>(
    null
  );
  const [pulsingServer, setPulsingServer] = useState<'server1' | 'server2' | 'server3' | null>(
    null
  );
  const pressStartRef = useRef<Partial<Record<'server1' | 'server2' | 'server3', number>>>({});
  const pulseTimerRef = useRef<number | null>(null);
  const suppressClickPulseRef = useRef(false);
  const [showAllPlatforms, setShowAllPlatforms] = useState(initialCategoriesView);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const viewParam = searchParams.get('view');
    const catParam = searchParams.get('category');
    if (viewParam === 'categories') {
      setShowAllPlatforms(true);
    }
    if (catParam) {
      setSelectedCategory(catParam);
      setSelectedSubCategory('All');
      setCurrentPage(1);
    }
  }, [searchParams]);
  const [platformSearch, setPlatformSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    let active = true;

    async function load() {
      if (!getCachedApprovedServices()) {
        setLoading(true);
      }
      setError(null);
      try {
        const list = await fetchApprovedServices();
        if (active) {
          setServices(list);
        }
      } catch (err) {
        if (active) {
          setError((err as Error)?.message || 'Failed to load approved services.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, []);

  const serverCounts = useMemo(() => {
    let server1 = 0;
    let server2 = 0;
    let server3 = 0;
    for (const s of services) {
      const key = getServiceServerKey(s.id, s.providerId);
      if (key === 'server3') server3++;
      else if (key === 'server2') server2++;
      else server1++;
    }
    return { server1, server2, server3 };
  }, [services]);

  const serverScopedServices = useMemo(() => {
    if (selectedServer === 'all') return services;
    return services.filter(
      (s) => getServiceServerKey(s.id, s.providerId) === selectedServer
    );
  }, [services, selectedServer]);

  const handleSelectServer = (srv: 'all' | 'server1' | 'server2' | 'server3') => {
    setSelectedServer((prev) => (srv !== 'all' && prev === srv ? 'all' : srv));
    setSelectedCategory('All');
    setSelectedSubCategory('All');
    setCurrentPage(1);
  };

  const triggerLiquidPulse = (srv: 'server1' | 'server2' | 'server3', durationMs = 560) => {
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    setPulsingServer(srv);
    pulseTimerRef.current = window.setTimeout(() => {
      setPulsingServer((cur) => (cur === srv ? null : cur));
      pulseTimerRef.current = null;
    }, durationMs);
  };

  const handleCardPressStart = (srv: 'server1' | 'server2' | 'server3') => {
    pressStartRef.current[srv] = Date.now();
    suppressClickPulseRef.current = false;
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
    setPulsingServer(null);
    setPressedServer(srv);
  };

  const handleCardPressEnd = (
    srv: 'server1' | 'server2' | 'server3',
    shouldPulseIfQuick: boolean
  ) => {
    const startedAt = pressStartRef.current[srv] ?? Date.now();
    const elapsed = Date.now() - startedAt;
    setPressedServer((cur) => (cur === srv ? null : cur));
    if (elapsed >= 540) {
      suppressClickPulseRef.current = true;
    } else if (shouldPulseIfQuick) {
      suppressClickPulseRef.current = true;
      triggerLiquidPulse(srv, Math.max(240, 560 - elapsed));
    }
  };

  const serverShowcaseCards = useMemo(
    () => [
      {
        key: 'server1' as const,
        title: 'SERVER 1',
        subtitle: 'Global Automated Network',
        count: serverCounts.server1,
        themeClass: 'server-card-theme-1',
        borderGrad: 'from-blue-600 via-blue-400 to-sky-400',
        titleGrad: 'from-white via-sky-100 to-blue-300',
        orbClass: 'bg-blue-500/25',
        badgeClass: 'bg-blue-500/15 text-blue-200 border-blue-400/40',
        activeRing: 'ring-2 ring-blue-400/85 shadow-[0_0_34px_-6px_rgba(59,130,246,0.72)]',
        icon: Server,
      },
      {
        key: 'server2' as const,
        title: 'SERVER 2',
        subtitle: 'Express High-Speed Grid',
        count: serverCounts.server2,
        themeClass: 'server-card-theme-2',
        borderGrad: 'from-cyan-400 via-sky-400 to-blue-500',
        titleGrad: 'from-white via-cyan-100 to-sky-300',
        orbClass: 'bg-cyan-500/25',
        badgeClass: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/40',
        activeRing: 'ring-2 ring-cyan-400/85 shadow-[0_0_34px_-6px_rgba(34,211,238,0.72)]',
        icon: Zap,
      },
      {
        key: 'server3' as const,
        title: 'SERVER 3',
        subtitle: 'Ultra All-Service Core',
        count: serverCounts.server3,
        themeClass: 'server-card-theme-3',
        borderGrad: 'from-violet-600 via-purple-500 to-fuchsia-400',
        titleGrad: 'from-white via-purple-100 to-violet-300',
        orbClass: 'bg-violet-500/25',
        badgeClass: 'bg-violet-500/15 text-violet-200 border-violet-400/40',
        activeRing: 'ring-2 ring-violet-400/85 shadow-[0_0_34px_-6px_rgba(168,85,247,0.72)]',
        icon: Sparkles,
      },
    ],
    [serverCounts]
  );

  // Dynamically derive all platforms from actual services sorted by count descending
  const platformStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of serverScopedServices) {
      const cat = s.category || 'Other';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [serverScopedServices]);

  const topPlatforms = useMemo(() => platformStats.slice(0, 14), [platformStats]);

  const filteredPlatformsModal = useMemo(() => {
    const q = platformSearch.trim().toLowerCase();
    if (!q) return platformStats;
    return platformStats.filter((p) => p.name.toLowerCase().includes(q));
  }, [platformStats, platformSearch]);

  // Dynamic sub-categories for selected platform
  const subCategories = useMemo(() => {
    if (selectedCategory === 'All') return [];
    const counts = new Map<string, number>();
    for (const s of serverScopedServices) {
      if (s.category === selectedCategory && s.subCategory) {
        counts.set(s.subCategory, (counts.get(s.subCategory) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [serverScopedServices, selectedCategory]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return serverScopedServices.filter((s) => {
      if (selectedCategory !== 'All' && s.category !== selectedCategory) return false;
      if (selectedSubCategory !== 'All' && s.subCategory !== selectedSubCategory) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        (s.subCategory || '').toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q) ||
        (s.externalServiceId || '').toLowerCase().includes(q)
      );
    });
  }, [serverScopedServices, selectedCategory, selectedSubCategory, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedServices = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  const handleSelectPlatform = (plat: string) => {
    setSelectedCategory(plat);
    setSelectedSubCategory('All');
    setCurrentPage(1);
    setShowAllPlatforms(false);
  };

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    setCurrentPage(1);
  };

  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    const maxButtons = 5;
    let start = Math.max(1, safePage - Math.floor(maxButtons / 2));
    const end = Math.min(totalPages, start + maxButtons - 1);
    start = Math.max(1, end - maxButtons + 1);
    for (let i = start; i <= end; i++) pages.push(i);
    return pages;
  }, [safePage, totalPages]);

  return (
    <div className="space-y-6">
      {/* Top 3-Server Motion Showcase */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {serverShowcaseCards.map((srv, idx) => {
          const Icon = srv.icon;
          const isSelected = selectedServer === srv.key;
          const isPressed = pressedServer === srv.key;
          const isFilling = isPressed || pulsingServer === srv.key;
          return (
            <button
              key={srv.key}
              type="button"
              aria-pressed={isSelected}
              data-pressed={isPressed ? 'true' : 'false'}
              data-filling={isFilling ? 'true' : 'false'}
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                handleCardPressStart(srv.key);
              }}
              onPointerUp={() => handleCardPressEnd(srv.key, true)}
              onPointerCancel={() => {
                setPressedServer((cur) => (cur === srv.key ? null : cur));
              }}
              onPointerLeave={() => {
                if (pressedServer === srv.key) {
                  setPressedServer(null);
                }
              }}
              onKeyDown={(e) => {
                if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) {
                  handleCardPressStart(srv.key);
                }
              }}
              onKeyUp={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  handleCardPressEnd(srv.key, true);
                }
              }}
              onBlur={() => {
                setPressedServer((cur) => (cur === srv.key ? null : cur));
              }}
              onClick={() => {
                if (!suppressClickPulseRef.current) {
                  triggerLiquidPulse(srv.key, 560);
                }
                suppressClickPulseRef.current = false;
                handleSelectServer(srv.key);
              }}
              className={`group relative rounded-2xl p-[1.5px] bg-gradient-to-r ${srv.borderGrad} server-card-shell ${srv.themeClass} text-left hover:-translate-y-1 cursor-pointer focus-visible:outline-none ${
                isSelected ? srv.activeRing : 'opacity-95 hover:opacity-100'
              }`}
              style={{ animationDelay: `${idx * 0.45}s` }}
            >
              <div className="server-card-inner relative h-full rounded-[14.5px] bg-slate-950/95 backdrop-blur-xl px-5 py-4 sm:py-5 overflow-hidden flex flex-col justify-between gap-3">
                {/* Ambient animated orb */}
                <div
                  className={`pointer-events-none absolute -top-12 -right-12 w-36 h-36 rounded-full blur-2xl animate-aurora ${srv.orbClass}`}
                  style={{ animationDelay: `${idx * 0.7}s` }}
                />

                {/* Liquid Fill Layer (clipped inside rounded card borders) */}
                <div className="server-liquid-stage" aria-hidden="true">
                  <div className="server-liquid-rise" />
                </div>

                {/* Subtle Glossy Glass Reflection */}
                <div className="server-card-glass-sheen" aria-hidden="true" />

                {/* Top-right Cracked-Glass / Frost Corner Effect */}
                <ServerCardCornerFrost idSuffix={srv.key} />

                <div className="relative z-10 flex items-start justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-200 mb-1.5 drop-shadow-[0_1px_2px_rgba(2,6,23,0.75)]">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)] animate-pulse" />
                      <span>ONLINE</span>
                    </div>
                    <div
                      className={`text-2xl sm:text-3xl font-black tracking-[0.08em] uppercase bg-gradient-to-r ${srv.titleGrad} bg-clip-text text-transparent animate-text-shimmer leading-none drop-shadow-[0_1px_6px_rgba(2,6,23,0.65)]`}
                    >
                      {srv.title}
                    </div>
                    <p
                      className={`text-xs mt-1.5 font-medium transition-colors duration-200 drop-shadow-[0_1px_2px_rgba(2,6,23,0.75)] ${
                        isFilling ? 'text-slate-100' : 'text-slate-300/90'
                      }`}
                    >
                      {srv.subtitle}
                    </p>
                  </div>

                  <div
                    className={`w-11 h-11 rounded-xl border flex items-center justify-center flex-shrink-0 animate-float backdrop-blur-md ${srv.badgeClass}`}
                    style={{ animationDelay: `${idx * 0.5}s` }}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                </div>

                <div
                  className={`relative z-10 flex items-center justify-between gap-2 pt-2.5 border-t transition-colors duration-200 ${
                    isFilling ? 'border-white/20' : 'border-slate-800/80'
                  }`}
                >
                  <span className="text-xs sm:text-sm font-extrabold font-mono text-white tracking-wide drop-shadow-[0_1px_2px_rgba(2,6,23,0.8)]">
                    {srv.count.toLocaleString()} SERVICES
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider border transition-colors ${
                      isSelected
                        ? srv.badgeClass
                        : 'bg-slate-900/90 text-slate-200 border-slate-700/80 group-hover:border-slate-500/80'
                    }`}
                  >
                    {isSelected ? 'Selected' : 'View All'}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-bold text-white">All Approved Services</h2>
            {!loading && services.length > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                {selectedServer === 'all'
                  ? 'All 3 Servers'
                  : selectedServer === 'server1'
                  ? 'Server 1'
                  : selectedServer === 'server2'
                  ? 'Server 2'
                  : 'Server 3'}{' '}
                · {serverScopedServices.length.toLocaleString()} Services · {platformStats.length} Platforms
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
            Browse active, admin-approved digital services across all servers and platforms available for ordering.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search service name, ID, or platform..."
              className="w-full pl-10 pr-8 py-2.5 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-500 text-xs sm:text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => handleSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleSelectServer('all')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer whitespace-nowrap ${
              selectedServer === 'all'
                ? 'bg-gradient-to-r from-indigo-600 via-fuchsia-600 to-cyan-600 text-white border-cyan-400/50 shadow-sm'
                : 'bg-slate-900 text-slate-300 hover:text-white border-slate-800'
            }`}
          >
            All Servers ({services.length.toLocaleString()})
          </button>

          {platformStats.length > 0 && (
            <select
              value={selectedCategory}
              onChange={(e) => handleSelectPlatform(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-500 text-xs sm:text-sm text-slate-100 focus:outline-none cursor-pointer"
              aria-label="Select platform"
            >
              <option value="All">All Platforms ({serverScopedServices.length.toLocaleString()})</option>
              {platformStats.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name} ({p.count.toLocaleString()})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Dynamic Platform Filter Pills */}
      {platformStats.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSelectPlatform('All')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                selectedCategory === 'All'
                  ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white'
                  : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              All ({serverScopedServices.length.toLocaleString()})
            </button>

            {topPlatforms.map((plat) => (
              <button
                key={plat.name}
                type="button"
                onClick={() => handleSelectPlatform(plat.name)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-2 ${
                  selectedCategory === plat.name
                    ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white'
                    : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
                }`}
              >
                <PlatformLogo platform={plat.name} size="xs" />
                <span>{plat.name}</span>
                <span className="opacity-70 font-mono text-[10px]">({plat.count.toLocaleString()})</span>
              </button>
            ))}

            {selectedCategory !== 'All' &&
              !topPlatforms.some((p) => p.name === selectedCategory) && (
                <button
                  type="button"
                  onClick={() => handleSelectPlatform(selectedCategory)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-indigo-600 to-cyan-600 text-white cursor-pointer inline-flex items-center gap-2"
                >
                  <PlatformLogo platform={selectedCategory} size="xs" />
                  <span>{selectedCategory}</span>
                </button>
              )}

            {platformStats.length > 14 && (
              <button
                type="button"
                onClick={() => setShowAllPlatforms((prev) => !prev)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 border border-indigo-500/40 text-indigo-300 hover:text-white hover:border-indigo-400 transition-all cursor-pointer inline-flex items-center gap-1.5"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>
                  {showAllPlatforms
                    ? 'Hide All Platforms'
                    : `All ${platformStats.length} Platforms`}
                </span>
              </button>
            )}
          </div>

          {/* Expandable All-Platforms Directory */}
          {showAllPlatforms && (
            <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">
                  All {platformStats.length} Supported Platforms
                </span>
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={platformSearch}
                    onChange={(e) => setPlatformSearch(e.target.value)}
                    placeholder="Filter platforms (e.g. Spotify, Roblox)..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-56 overflow-y-auto pr-1">
                {filteredPlatformsModal.map((plat) => (
                  <button
                    key={plat.name}
                    type="button"
                    onClick={() => handleSelectPlatform(plat.name)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                      selectedCategory === plat.name
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                        : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    <PlatformLogo platform={plat.name} size="xs" />
                    <span>{plat.name}</span>
                    <span className="text-slate-400 font-mono text-[10px]">({plat.count.toLocaleString()})</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Dynamic Sub-Category Filter when a Platform is Selected */}
          {selectedCategory !== 'All' && subCategories.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Sub-Category:
              </span>
              <select
                value={selectedSubCategory}
                onChange={(e) => {
                  setSelectedSubCategory(e.target.value);
                  setCurrentPage(1);
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
              >
                <option value="All">All {selectedCategory} Categories</option>
                {subCategories.map((sc) => (
                  <option key={sc.name} value={sc.name}>
                    {sc.name} ({sc.count})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <CardsSkeleton count={6} />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-12 text-center">
          <Layers className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <h3 className="text-base font-bold text-white mb-1">No active services available</h3>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
            {services.length === 0
              ? 'No admin-approved services have been published yet. Please check back soon.'
              : 'No services matched your search or category filter.'}
          </p>
        </div>
      ) : (
        <>
          {/* Results Count & Page Status */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              Showing{' '}
              <strong className="text-white">
                {((safePage - 1) * PAGE_SIZE + 1).toLocaleString()}–
                {Math.min(safePage * PAGE_SIZE, filtered.length).toLocaleString()}
              </strong>{' '}
              of <strong className="text-white">{filtered.length.toLocaleString()}</strong> services
              {selectedCategory !== 'All' ? ` in ${selectedCategory}` : ''}
            </span>
            {(selectedCategory !== 'All' || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  setSelectedSubCategory('All');
                  setSearchQuery('');
                  setCurrentPage(1);
                }}
                className="text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Filters</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {paginatedServices.map((service) => {
              const srvKey = getServiceServerKey(service.id, service.providerId);
              return (
              <div
                key={service.id}
                className="rounded-2xl bg-slate-900/70 border border-slate-800 hover:border-indigo-500/40 p-6 flex flex-col justify-between transition-all"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                        {service.category}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                          srvKey === 'server3'
                            ? 'bg-fuchsia-500/10 text-fuchsia-300 border-fuchsia-500/25'
                            : srvKey === 'server2'
                            ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                            : 'bg-indigo-500/10 text-indigo-300 border-indigo-500/25'
                        }`}
                      >
                        {srvKey === 'server3'
                          ? 'Server 3'
                          : srvKey === 'server2'
                          ? 'Server 2'
                          : 'Server 1'}
                      </span>
                      {service.externalServiceId && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                          #{service.externalServiceId}
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 flex-shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Available
                    </span>
                  </div>

                  <div className="flex items-start gap-3 mb-2.5">
                    <PlatformLogo platform={service.category} size="md" className="mt-0.5" />
                    <h3 className="text-base font-bold text-white leading-snug">
                      {service.name}
                    </h3>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-4 line-clamp-3">
                    {service.description || service.subCategory || 'Digital service ready for instant order.'}
                  </p>

                  <div className="space-y-2 pt-4 border-t border-slate-800/80 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Selling Price (per 1,000):</span>
                      <span className="font-bold text-cyan-300">
                        {formatCurrency(service.pricePer1000)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Min / Max Quantity:</span>
                      <span className="font-mono text-slate-200">
                        {service.minQuantity.toLocaleString()} – {service.maxQuantity.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => navigate(`/dashboard/new-order?serviceId=${service.id}`)}
                  className="mt-6 w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-xs font-semibold text-white transition-all cursor-pointer"
                >
                  <span>Place Order</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              );
            })}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-800/80">
              <div className="text-xs text-slate-400">
                Page <strong className="text-white">{safePage}</strong> of{' '}
                <strong className="text-white">{totalPages.toLocaleString()}</strong>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>

                {pageNumbers[0] > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setCurrentPage(1)}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
                    >
                      1
                    </button>
                    {pageNumbers[0] > 2 && <span className="text-slate-500 px-1">…</span>}
                  </>
                )}

                {pageNumbers.map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setCurrentPage(num)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                      safePage === num
                        ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white'
                        : 'bg-slate-900 border border-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    {num}
                  </button>
                ))}

                {pageNumbers[pageNumbers.length - 1] < totalPages && (
                  <>
                    {pageNumbers[pageNumbers.length - 1] < totalPages - 1 && (
                      <span className="text-slate-500 px-1">…</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setCurrentPage(totalPages)}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
                    >
                      {totalPages}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
