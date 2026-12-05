import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams, Link } from 'react-router-dom';
import {
  PlusCircle,
  Wallet,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Layers,
  ChevronDown,
  Search,
  Check,
  Clock,
  RefreshCw,
  XCircle,
  Copy,
  Sparkles,
  ArrowRight,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency } from '../../lib/formatters';
import { TableSkeleton } from '../../components/dashboard/LoadingSkeleton';
import { PlatformLogo } from '../../components/PlatformLogo';
import { fetchApprovedServices, getCachedApprovedServices } from '../../lib/servicesManager';
import { fetchUserWalletAndTransactions, getApiBase } from '../../lib/walletApi';
import {
  calculateOrderPricing,
  calculateOrderPricingFromINR,
  getPricingConfig,
  DEFAULT_USD_INR_RATE,
  MARKUP_MULTIPLIER,
  MARKUP_PERCENT,
  SERVER2_MARKUP_MULTIPLIER,
  SERVER2_MARKUP_PERCENT,
} from '../../lib/pricing';
import type { ServiceDoc } from '../../types/dashboard';

export const NewOrderPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const preselectedId = searchParams.get('serviceId') || '';

  const initialIsServer2 = preselectedId.startsWith('primesmm-');
  const initialCached = getCachedApprovedServices();
  const initialPool = initialCached
    ? initialCached.filter((s) => {
        const isS2 = s.id.startsWith('primesmm-') || s.providerId === 'prov_primesmm_v2';
        return initialIsServer2 ? isS2 : !isS2;
      })
    : [];
  const initialPre =
    initialPool.length > 0
      ? initialPool.find((s) => s.id === preselectedId) || initialPool[0]
      : null;

  const [services, setServices] = useState<ServiceDoc[]>(initialCached || []);
  const [walletBalance, setWalletBalance] = useState(0);
  const [loading, setLoading] = useState(!initialCached);
  const [submitting, setSubmitting] = useState(false);

  const [selectedServer, setSelectedServer] = useState<'server1' | 'server2'>(
    initialIsServer2 ? 'server2' : 'server1'
  );
  const [selectedCategory, setSelectedCategory] = useState(initialPre?.category || '');
  const [selectedServiceId, setSelectedServiceId] = useState(initialPre?.id || '');
  const [target, setTarget] = useState('');
  const [quantity, setQuantity] = useState<string>(initialPre ? String(initialPre.minQuantity) : '');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const [exchangeRate, setExchangeRate] = useState<number>(DEFAULT_USD_INR_RATE);
  const [platformOpen, setPlatformOpen] = useState(false);
  const [platformSearch, setPlatformSearch] = useState('');
  const [serviceOpen, setServiceOpen] = useState(false);
  const [serviceSearch, setServiceSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [orderPopup, setOrderPopup] = useState<{
    orderId: string;
    serviceName: string;
    serverLabel: string;
    target: string;
    quantity: number;
    totalAmount: number;
    remainingBalance: number;
    status: string;
    providerOrderId?: string;
  } | null>(null);
  const [copiedPopupId, setCopiedPopupId] = useState(false);

  const platformMenuRef = useRef<HTMLDivElement>(null);
  const serviceMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (platformMenuRef.current && !platformMenuRef.current.contains(e.target as Node)) {
        setPlatformOpen(false);
      }
      if (serviceMenuRef.current && !serviceMenuRef.current.contains(e.target as Node)) {
        setServiceOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    let active = true;

    async function loadOrderForm() {
      if (!user) return;
      if (!getCachedApprovedServices()) {
        setLoading(true);
      }
      setError(null);
      try {
        const [loadedServices, walletResult, pricingConfig] = await Promise.all([
          fetchApprovedServices(),
          fetchUserWalletAndTransactions(user.uid).catch(() => null),
          getPricingConfig().catch(() => ({ usdInrRate: DEFAULT_USD_INR_RATE })),
        ]);

        if (!active) return;
        setServices(loadedServices);
        if (pricingConfig?.usdInrRate) {
          setExchangeRate(pricingConfig.usdInrRate);
        }

        if (walletResult?.wallet) {
          setWalletBalance(Number(walletResult.wallet.availableBalance || 0));
        }

        if (loadedServices.length > 0) {
          const explicitPre = preselectedId
            ? loadedServices.find((s) => s.id === preselectedId)
            : undefined;
          const targetServer: 'server1' | 'server2' = explicitPre
            ? explicitPre.id.startsWith('primesmm-') ||
              explicitPre.providerId === 'prov_primesmm_v2'
              ? 'server2'
              : 'server1'
            : preselectedId.startsWith('primesmm-')
            ? 'server2'
            : 'server1';
          setSelectedServer(targetServer);
          const pool = loadedServices.filter((s) => {
            const isS2 = s.id.startsWith('primesmm-') || s.providerId === 'prov_primesmm_v2';
            return targetServer === 'server2' ? isS2 : !isS2;
          });
          const pre = explicitPre || pool[0] || loadedServices[0];
          setSelectedCategory(pre.category);
          setSelectedServiceId(pre.id);
          setQuantity(String(pre.minQuantity));
        }
      } catch (err) {
        if (active) {
          setError((err as Error)?.message || 'Failed to load services and wallet balance.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadOrderForm();
    return () => {
      active = false;
    };
  }, [user, preselectedId]);

  const serverScopedServices = useMemo(() => {
    return services.filter((s) => {
      const isServer2 =
        s.id.startsWith('primesmm-') || s.providerId === 'prov_primesmm_v2';
      return selectedServer === 'server2' ? isServer2 : !isServer2;
    });
  }, [services, selectedServer]);

  const categoryStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of serverScopedServices) {
      counts.set(s.category, (counts.get(s.category) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [serverScopedServices]);

  const topQuickPlatforms = useMemo(() => categoryStats.slice(0, 8), [categoryStats]);

  const filteredPlatforms = useMemo(() => {
    const q = platformSearch.trim().toLowerCase();
    if (!q) return categoryStats;
    return categoryStats.filter((c) => c.name.toLowerCase().includes(q));
  }, [categoryStats, platformSearch]);

  const categoryServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    return serverScopedServices.filter((s) => {
      if (s.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.subCategory || '').toLowerCase().includes(q) ||
        (s.externalServiceId || '').toLowerCase().includes(q)
      );
    });
  }, [serverScopedServices, selectedCategory, serviceSearch]);

  const visibleServiceOptions = useMemo(
    () => categoryServices.slice(0, 200),
    [categoryServices]
  );

  const currentService = services.find((s) => s.id === selectedServiceId) || null;
  const selectedCategoryCount =
    categoryStats.find((c) => c.name === selectedCategory)?.count || 0;

  const qtyNum = Number(quantity) || 0;

  const isCurrentServer2 = Boolean(
    currentService &&
      (currentService.id.startsWith('primesmm-') ||
        currentService.providerId === 'prov_primesmm_v2')
  );
  const currentMarkupPercent = isCurrentServer2 ? SERVER2_MARKUP_PERCENT : MARKUP_PERCENT;
  const currentMarkupMultiplier = isCurrentServer2
    ? SERVER2_MARKUP_MULTIPLIER
    : MARKUP_MULTIPLIER;

  // Server 1: Cost × 1.25 (+25%), Server 2: Cost × 1.30 (+30%)
  const orderPricing = currentService
    ? currentService.providerRateUSD
      ? calculateOrderPricing(currentService.providerRateUSD, qtyNum, exchangeRate)
      : calculateOrderPricingFromINR(
          currentService.providerCost ||
            currentService.pricePer1000 / currentMarkupMultiplier,
          qtyNum,
          0,
          exchangeRate,
          currentMarkupPercent
        )
    : null;

  const estimatedTotal = orderPricing ? orderPricing.sellingPrice : 0;

  const handleServerChange = (srv: 'server1' | 'server2') => {
    setSelectedServer(srv);
    setPlatformOpen(false);
    setServiceOpen(false);
    setPlatformSearch('');
    setServiceSearch('');
    const pool = services.filter((s) => {
      const isServer2 = s.id.startsWith('primesmm-') || s.providerId === 'prov_primesmm_v2';
      return srv === 'server2' ? isServer2 : !isServer2;
    });
    const first = pool.find((s) => s.category === selectedCategory) || pool[0];
    if (first) {
      setSelectedCategory(first.category);
      setSelectedServiceId(first.id);
      setQuantity(String(first.minQuantity));
    } else {
      setSelectedCategory('');
      setSelectedServiceId('');
      setQuantity('');
    }
  };

  const handleCategoryChange = (cat: string) => {
    setSelectedCategory(cat);
    setPlatformOpen(false);
    setPlatformSearch('');
    setServiceSearch('');
    const first = serverScopedServices.find((s) => s.category === cat);
    if (first) {
      setSelectedServiceId(first.id);
      setQuantity(String(first.minQuantity));
    }
  };

  const handleServiceChange = (id: string) => {
    setSelectedServiceId(id);
    setServiceOpen(false);
    const svc = services.find((s) => s.id === id);
    if (svc) {
      setQuantity(String(svc.minQuantity));
    }
  };

  const handleConfirmOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !currentService) return;

    setError(null);
    setSuccessMsg(null);

    const trimmedTarget = target.trim();
    if (trimmedTarget.length < 3) {
      setError('Please enter valid target or required details (at least 3 characters).');
      return;
    }

    if (!Number.isInteger(qtyNum) || qtyNum < currentService.minQuantity || qtyNum > currentService.maxQuantity) {
      setError(
        `Quantity must be a whole number between ${currentService.minQuantity.toLocaleString()} and ${currentService.maxQuantity.toLocaleString()}.`
      );
      return;
    }

    if (walletBalance < estimatedTotal) {
      setError('Insufficient wallet balance. Please add funds.');
      return;
    }

    setSubmitting(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`${getApiBase()}/api/orders/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          serviceId: currentService.id,
          target: trimmedTarget,
          quantity: qtyNum,
          idempotencyKey,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          'Server-side order API (/api/orders/create) is unavailable on static hosting. Please deploy via Cloudflare Workers.'
        );
      }

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        orderId?: string;
        totalAmount?: number;
        remainingBalance?: number;
        status?: string;
        providerOrderId?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || 'Failed to place order.');
      }

      if (typeof data.remainingBalance === 'number') {
        setWalletBalance(data.remainingBalance);
      }
      try {
        window.dispatchEvent(new Event('vault:wallet-updated'));
      } catch {
        // ignore
      }
      const deducted = typeof data.totalAmount === 'number' ? data.totalAmount : estimatedTotal;
      const rem = typeof data.remainingBalance === 'number' ? data.remainingBalance : Math.max(0, walletBalance - deducted);
      const createdId = data.orderId || 'VP-ORDER';
      setSuccessMsg(
        `Order ${createdId} placed successfully! ${formatCurrency(deducted, 'INR')} deducted • Remaining balance: ${formatCurrency(rem, 'INR')}`
      );
      setCopiedPopupId(false);
      setOrderPopup({
        orderId: createdId,
        serviceName: currentService.name,
        serverLabel: selectedServer === 'server2' ? 'Server 2 (PrimeSMM)' : 'Server 1 (NotPanel)',
        target: trimmedTarget,
        quantity: qtyNum,
        totalAmount: deducted,
        remainingBalance: rem,
        status: data.status || (data.providerOrderId ? 'Processing' : 'Pending'),
        providerOrderId: data.providerOrderId ? String(data.providerOrderId) : undefined,
      });
      setTarget('');
      setIdempotencyKey(crypto.randomUUID());
    } catch (err) {
      setError((err as Error)?.message || 'Order submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <TableSkeleton rows={6} />;
  }

  if (services.length === 0) {
    return (
      <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-12 text-center">
        <Layers className="w-10 h-10 text-slate-600 mx-auto mb-3" />
        <h3 className="text-base font-bold text-white mb-1">No services available to order</h3>
        <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
          Once an administrator approves and activates services, they will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Place a New Order</h2>
        <p className="text-xs sm:text-sm text-slate-400">
          Choose a platform across {categoryStats.length} networks, select your service, and confirm.
        </p>
      </div>

      {/* Available Wallet Balance Banner */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-400">Available Wallet Balance</div>
            <div className="text-lg font-extrabold text-white">{formatCurrency(walletBalance)}</div>
          </div>
        </div>
        <Link
          to="/dashboard/wallet"
          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-cyan-300 transition-colors"
        >
          Manage Wallet
        </Link>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs sm:text-sm text-emerald-300 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      <form
        onSubmit={handleConfirmOrder}
        className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6 sm:p-8 space-y-6"
      >
        {/* API Server Switcher */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-300">
            Select Server
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            {(['server1', 'server2'] as const).map((srv) => {
              const count = services.filter((s) => {
                const isServer2 =
                  s.id.startsWith('primesmm-') || s.providerId === 'prov_primesmm_v2';
                return srv === 'server2' ? isServer2 : !isServer2;
              }).length;
              return (
                <button
                  key={srv}
                  type="button"
                  onClick={() => handleServerChange(srv)}
                  className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer flex items-center justify-between ${
                    selectedServer === srv
                      ? srv === 'server2'
                        ? 'bg-gradient-to-r from-emerald-600 to-cyan-600 text-white border-cyan-400/50 shadow-md shadow-emerald-600/20'
                        : 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white border-cyan-400/50 shadow-md shadow-indigo-600/20'
                      : 'bg-slate-950/80 text-slate-300 hover:text-white border-slate-800'
                  }`}
                >
                  <span>{srv === 'server1' ? 'Server 1' : 'Server 2'}</span>
                  <span className="text-[11px] font-mono opacity-85">
                    {count.toLocaleString()} services
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Popular Platforms Bar */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-300">
            Popular Platforms
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {topQuickPlatforms.map((plat) => {
              const isSelected = selectedCategory === plat.name;
              return (
                <button
                  key={plat.name}
                  type="button"
                  onClick={() => handleCategoryChange(plat.name)}
                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-600/20 border-cyan-500/60 shadow-sm shadow-cyan-500/10 text-white'
                      : 'bg-slate-950/80 border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white'
                  }`}
                >
                  <PlatformLogo platform={plat.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate">{plat.name}</div>
                    <div className="text-[10px] text-slate-400 font-mono">
                      {plat.count.toLocaleString()}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Searchable Platform Selector (All 133 Platforms with Logos) */}
        <div ref={platformMenuRef} className="relative space-y-1.5">
          <label className="block text-xs font-semibold text-slate-300">
            Select Platform / Category ({categoryStats.length} available)
          </label>
          <button
            type="button"
            onClick={() => {
              setPlatformOpen((o) => !o);
              setServiceOpen(false);
            }}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-cyan-500 text-sm text-white flex items-center justify-between gap-3 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <PlatformLogo platform={selectedCategory} size="sm" />
              <span className="font-semibold truncate">{selectedCategory || 'Choose platform'}</span>
              <span className="text-xs text-slate-400 font-mono flex-shrink-0">
                ({selectedCategoryCount.toLocaleString()} services)
              </span>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform flex-shrink-0 ${
                platformOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {platformOpen && (
            <div className="absolute z-40 mt-1.5 w-full rounded-2xl bg-slate-950 border border-slate-700/80 shadow-2xl shadow-black/80 overflow-hidden">
              <div className="p-2.5 border-b border-slate-800 bg-slate-900/60">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={platformSearch}
                    onChange={(e) => setPlatformSearch(e.target.value)}
                    placeholder="Search platform (e.g. Spotify, Discord, Facebook, Twitch)..."
                    autoFocus
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 text-xs text-white placeholder-slate-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/40 p-1.5">
                {filteredPlatforms.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    No matching platforms found.
                  </div>
                ) : (
                  filteredPlatforms.map((cat) => {
                    const active = selectedCategory === cat.name;
                    return (
                      <button
                        key={cat.name}
                        type="button"
                        onClick={() => handleCategoryChange(cat.name)}
                        className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-indigo-600/20 text-white'
                            : 'hover:bg-slate-900 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <PlatformLogo platform={cat.name} size="sm" />
                          <span className="text-xs sm:text-sm font-medium truncate">
                            {cat.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-slate-400">
                            {cat.count.toLocaleString()}
                          </span>
                          {active && <Check className="w-3.5 h-3.5 text-cyan-400" />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Custom Searchable Service Selector with Platform Logo in Front of Every Service */}
        <div ref={serviceMenuRef} className="relative space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-slate-300">
              Select Service ({categoryServices.length.toLocaleString()} in {selectedCategory})
            </label>
          </div>

          <button
            type="button"
            onClick={() => {
              setServiceOpen((o) => !o);
              setPlatformOpen(false);
            }}
            className="w-full px-3.5 py-3 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-cyan-500 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
          >
            {currentService ? (
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <PlatformLogo platform={currentService.category} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {currentService.externalServiceId && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 flex-shrink-0">
                        #{currentService.externalServiceId}
                      </span>
                    )}
                    <span className="text-xs sm:text-sm font-semibold text-white truncate">
                      {currentService.name}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                    {currentService.subCategory && (
                      <span className="text-indigo-300">{currentService.subCategory}</span>
                    )}
                    <span>•</span>
                    <span className="font-semibold text-emerald-400">
                      {formatCurrency(currentService.pricePer1000)} / 1,000
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <span className="text-sm text-slate-400">Select a service...</span>
            )}
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform flex-shrink-0 ${
                serviceOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {serviceOpen && (
            <div className="absolute z-40 mt-1.5 w-full rounded-2xl bg-slate-950 border border-slate-700/80 shadow-2xl shadow-black/80 overflow-hidden">
              <div className="p-2.5 border-b border-slate-800 bg-slate-900/60 space-y-1.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={serviceSearch}
                    onChange={(e) => setServiceSearch(e.target.value)}
                    placeholder={`Search ${selectedCategory} services by name, ID, or type...`}
                    autoFocus
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 text-xs text-white placeholder-slate-500 focus:outline-none"
                  />
                </div>
                {categoryServices.length > 200 && (
                  <div className="text-[10px] text-slate-400 px-1">
                    Showing top 200 of {categoryServices.length.toLocaleString()} services — type keywords to narrow results.
                  </div>
                )}
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/40 p-1.5">
                {visibleServiceOptions.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    No matching services found in {selectedCategory}.
                  </div>
                ) : (
                  visibleServiceOptions.map((svc) => {
                    const active = selectedServiceId === svc.id;
                    return (
                      <button
                        key={svc.id}
                        type="button"
                        onClick={() => handleServiceChange(svc.id)}
                        className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-indigo-600/20 border border-cyan-500/30 text-white'
                            : 'hover:bg-slate-900 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <PlatformLogo platform={svc.category} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {svc.externalServiceId && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 flex-shrink-0">
                                  #{svc.externalServiceId}
                                </span>
                              )}
                              <span className="text-xs font-semibold truncate">{svc.name}</span>
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                              {svc.subCategory ? `${svc.subCategory} · ` : ''}
                              Min {svc.minQuantity.toLocaleString()} – Max {svc.maxQuantity.toLocaleString()}
                            </div>
                          </div>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <div className="text-xs font-bold text-cyan-300 font-mono">
                            {formatCurrency(svc.pricePer1000)}
                          </div>
                          <div className="text-[10px] text-slate-500">per 1K</div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Selected Service Details & Feature Pills */}
          {currentService && (
            <div className="rounded-xl bg-slate-950/70 border border-slate-800/80 p-3.5 space-y-2">
              <p className="text-xs text-slate-300 leading-relaxed">
                {currentService.description || 'Verified service ready for instant order.'}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                {currentService.subCategory && (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 font-medium">
                    {currentService.subCategory}
                  </span>
                )}
                {currentService.refill !== undefined && (
                  <span
                    className={`px-2 py-0.5 rounded-full border font-medium inline-flex items-center gap-1 ${
                      currentService.refill
                        ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                        : 'bg-slate-900 text-slate-400 border-slate-800'
                    }`}
                  >
                    <RefreshCw className="w-2.5 h-2.5" />
                    {currentService.refill ? 'Refill Supported' : 'No Refill'}
                  </span>
                )}
                {currentService.cancel && (
                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/25 font-medium inline-flex items-center gap-1">
                    <XCircle className="w-2.5 h-2.5" />
                    Cancel Enabled
                  </span>
                )}
                {currentService.averageTimeMinutes && currentService.averageTimeMinutes > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-slate-900 text-slate-300 border border-slate-800 font-medium inline-flex items-center gap-1">
                    <Clock className="w-2.5 h-2.5 text-amber-400" />
                    Avg ~{currentService.averageTimeMinutes} min
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">
            Target or Required Details
          </label>
          <input
            type="text"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="Enter link, username, or required order details"
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 text-sm text-white placeholder-slate-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">
            Quantity
          </label>
          <input
            type="number"
            value={quantity}
            min={currentService?.minQuantity || 1}
            max={currentService?.maxQuantity || 1000000}
            onChange={(e) => setQuantity(e.target.value)}
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 text-sm text-white focus:outline-none"
          />
          {currentService && (
            <p className="text-[11px] text-slate-400 mt-1 font-mono">
              Min: {currentService.minQuantity.toLocaleString()} | Max:{' '}
              {currentService.maxQuantity.toLocaleString()}
            </p>
          )}
        </div>

        {/* Pricing Summary */}
        <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-4 space-y-2 text-xs sm:text-sm">
          <div className="flex items-center justify-between text-slate-400">
            <span>Service Price (per 1,000):</span>
            <span className="font-semibold text-slate-200">
              {currentService ? formatCurrency(currentService.pricePer1000) : formatCurrency(0)}
            </span>
          </div>
          <div className="flex items-center justify-between border-t border-slate-800 pt-2">
            <span className="font-semibold text-white">Estimated Total Cost:</span>
            <span className="text-lg font-extrabold text-cyan-400">
              {formatCurrency(estimatedTotal)}
            </span>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-500 hover:from-indigo-500 hover:to-cyan-400 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {submitting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <PlusCircle className="w-4 h-4" />
          )}
          <span>{submitting ? 'Submitting Order...' : 'Confirm Order'}</span>
        </button>
      </form>

      {/* Animated Colorful Order Success Confirmation Popup (portaled to body, anchored higher on screen) */}
      {orderPopup &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-start justify-center pt-6 sm:pt-12 pb-6 px-4 overflow-y-auto bg-slate-950/80 backdrop-blur-md"
            onClick={() => setOrderPopup(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md rounded-3xl p-[1.5px] bg-gradient-to-br from-fuchsia-500/70 via-cyan-400/70 to-emerald-400/70 shadow-[0_24px_80px_-15px_rgba(34,211,238,0.4)] animate-order-pop"
            >
              <div className="relative rounded-[22.5px] bg-gradient-to-b from-slate-900 via-[#0d1328] to-slate-950 p-5 sm:p-6 overflow-hidden">
                {/* Multi-color ambient glows */}
                <div className="pointer-events-none absolute -top-24 -left-12 w-56 h-56 rounded-full bg-fuchsia-500/25 blur-3xl" />
                <div className="pointer-events-none absolute -top-24 -right-12 w-56 h-56 rounded-full bg-cyan-500/25 blur-3xl" />
                <div className="pointer-events-none absolute -bottom-24 left-1/2 -translate-x-1/2 w-64 h-44 rounded-full bg-emerald-500/20 blur-3xl" />

                {/* Top rainbow accent bar */}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-rose-500 via-amber-400 via-emerald-400 to-cyan-400" />

                <button
                  type="button"
                  onClick={() => setOrderPopup(null)}
                  className="absolute top-3.5 right-3.5 z-10 p-1.5 rounded-xl bg-slate-800/80 border border-slate-700/70 text-slate-300 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer"
                  aria-label="Close popup"
                >
                  <X className="w-4 h-4" />
                </button>

                {/* Animated Checkmark + Colorful Confetti Sparkles */}
                <div className="relative flex flex-col items-center text-center pt-1 pb-4">
                  <div className="relative flex items-center justify-center w-20 h-20 mb-3">
                    <span className="absolute inset-0 rounded-full border-2 border-fuchsia-400/45 animate-ripple-ring" />
                    <span
                      className="absolute inset-0 rounded-full border-2 border-cyan-400/45 animate-ripple-ring"
                      style={{ animationDelay: '0.45s' }}
                    />

                    {/* Colorful confetti particles */}
                    {[
                      { tx: '-74px', ty: '-54px', rot: '120deg', color: 'bg-fuchsia-400' },
                      { tx: '74px', ty: '-52px', rot: '-140deg', color: 'bg-cyan-400' },
                      { tx: '-88px', ty: '8px', rot: '90deg', color: 'bg-amber-400' },
                      { tx: '88px', ty: '6px', rot: '-90deg', color: 'bg-emerald-400' },
                      { tx: '-46px', ty: '-78px', rot: '200deg', color: 'bg-rose-400' },
                      { tx: '48px', ty: '-76px', rot: '-200deg', color: 'bg-violet-400' },
                      { tx: '-64px', ty: '42px', rot: '45deg', color: 'bg-sky-400' },
                      { tx: '64px', ty: '42px', rot: '-45deg', color: 'bg-lime-400' },
                    ].map((p, idx) => (
                      <span
                        key={idx}
                        style={
                          {
                            '--tx': p.tx,
                            '--ty': p.ty,
                            '--rot': p.rot,
                          } as React.CSSProperties
                        }
                        className={`absolute w-2.5 h-2.5 rounded-sm ${p.color} shadow-sm animate-confetti-dot`}
                      />
                    ))}

                    <div className="relative w-16 h-16 rounded-full bg-gradient-to-br from-emerald-400 via-cyan-400 to-indigo-500 p-0.5 shadow-xl shadow-cyan-500/35">
                      <div className="w-full h-full rounded-full bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center">
                        <svg
                          viewBox="0 0 32 32"
                          className="w-9 h-9 text-slate-950"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="3.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M7 16.5L13.2 22.5L25 10.5" className="animate-check-draw" />
                        </svg>
                      </div>
                    </div>
                  </div>

                  <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gradient-to-r from-fuchsia-500/20 via-indigo-500/20 to-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[11px] font-bold mb-2 shadow-sm">
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>
                      {orderPopup.providerOrderId
                        ? `Dispatched Automatically • API #${orderPopup.providerOrderId}`
                        : 'Order Confirmed & Queued'}
                    </span>
                  </div>

                  <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight bg-gradient-to-r from-white via-cyan-200 to-emerald-300 bg-clip-text text-transparent">
                    Order Placed Successfully!
                  </h3>
                  <p className="text-xs text-slate-300 mt-1">
                    {orderPopup.serverLabel} • Status:{' '}
                    <span className="inline-block px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 font-bold">
                      {orderPopup.status}
                    </span>
                  </p>
                </div>

                {/* Colorful Order Receipt Card */}
                <div className="relative rounded-2xl bg-slate-950/85 border border-indigo-500/30 p-4 space-y-3 text-xs shadow-inner">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800/90">
                    <span className="text-slate-400 font-medium">Order ID</span>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2.5 py-0.5 rounded-lg bg-indigo-500/15 border border-indigo-400/30 font-mono font-bold text-indigo-200">
                        {orderPopup.orderId}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(orderPopup.orderId).catch(() => {});
                          setCopiedPopupId(true);
                          setTimeout(() => setCopiedPopupId(false), 1600);
                        }}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-indigo-600/40 border border-slate-700 text-slate-200 hover:text-white transition-colors cursor-pointer"
                        title="Copy Order ID"
                      >
                        {copiedPopupId ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="text-slate-400 text-[11px] mb-0.5">Service</div>
                    <div className="font-semibold text-white break-words">{orderPopup.serviceName}</div>
                  </div>

                  <div>
                    <div className="text-slate-400 text-[11px] mb-0.5">Target Link</div>
                    <div className="font-mono text-fuchsia-300 bg-fuchsia-500/10 border border-fuchsia-500/20 rounded-lg px-2.5 py-1.5 break-all text-[11px]">
                      {orderPopup.target}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="rounded-xl bg-indigo-500/10 border border-indigo-400/25 p-2 text-center">
                      <div className="text-indigo-300/80 text-[10px] font-semibold uppercase">Quantity</div>
                      <div className="font-extrabold text-white font-mono text-sm mt-0.5">
                        {orderPopup.quantity.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 p-2 text-center">
                      <div className="text-amber-300/80 text-[10px] font-semibold uppercase">Paid</div>
                      <div className="font-extrabold text-amber-300 font-mono text-sm mt-0.5">
                        {formatCurrency(orderPopup.totalAmount)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 p-2 text-center">
                      <div className="text-emerald-300/80 text-[10px] font-semibold uppercase">Balance</div>
                      <div className="font-extrabold text-emerald-300 font-mono text-sm mt-0.5">
                        {formatCurrency(orderPopup.remainingBalance)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="grid grid-cols-2 gap-3 mt-4">
                  <Link
                    to="/dashboard/orders"
                    className="flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600/80 to-violet-600/80 hover:from-indigo-500 hover:to-violet-500 border border-indigo-400/40 text-xs font-bold text-white shadow-md shadow-indigo-600/25 transition-all"
                  >
                    <span>View My Orders</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setOrderPopup(null)}
                    className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-teal-400 hover:brightness-110 text-xs font-extrabold text-slate-950 shadow-lg shadow-cyan-500/25 transition-all cursor-pointer"
                  >
                    Place Another ✨
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
