import React, { useEffect, useMemo, useState } from 'react';
import {
  TrendingUp,
  Search,
  RefreshCw,
  Save,
  CheckCircle2,
  DollarSign,
  Activity,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { fetchAllOrdersForAdmin } from '../../lib/walletApi';
import { useToast } from '../../components/admin/ToastProvider';
import { PlatformLogo } from '../../components/PlatformLogo';
import {
  clearServicesCache,
  fetchAdminSyncDiagnostics,
  fetchAllAdminServices,
  recalculateAllServicesInDatabase,
  triggerServerCatalogSync,
} from '../../lib/servicesManager';
import {
  getPricingConfig,
  getServerMarkupConfig,
  getServiceServerKey,
  DEFAULT_USD_INR_RATE,
  MARKUP_PERCENT,
  type PricingConfig,
  type ServiceServerKey,
} from '../../lib/pricing';
import type { ServiceDoc } from '../../types/dashboard';
import type { NotPanelSyncDiagnostics } from '../../types/admin';

interface PricingRow extends ServiceDoc {
  providerRateUSD?: number;
  providerCost: number;
  expectedProfit: number;
  grossMarginPercent: number;
}

const PAGE_SIZE = 50;

export const PricingProfitPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [services, setServices] = useState<PricingRow[]>([]);
  const [diagnostics, setDiagnostics] = useState<NotPanelSyncDiagnostics | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedServer, setSelectedServer] = useState<ServiceServerKey>('server1');
  const [platformFilter, setPlatformFilter] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);

  // Centralized Pricing Settings State
  const [exchangeRate, setExchangeRate] = useState<string>(String(DEFAULT_USD_INR_RATE));
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [savingRate, setSavingRate] = useState(false);
  const [syncingRates, setSyncingRates] = useState(false);

  // Financial aggregates
  const [totalRevenue, setTotalRevenue] = useState(0);
  const [totalProviderCosts, setTotalProviderCosts] = useState(0);
  const [totalRefunds, setTotalRefunds] = useState(0);

  const fetchPricingData = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const [config, allServices, diag, allOrders] = await Promise.all([
        getPricingConfig().catch(
          () =>
            ({
              usdInrRate: DEFAULT_USD_INR_RATE,
              markupPercent: MARKUP_PERCENT,
              lastSyncedAt: null,
            }) as PricingConfig
        ),
        fetchAllAdminServices({ forceRefresh }),
        fetchAdminSyncDiagnostics().catch(() => null),
        fetchAllOrdersForAdmin().catch(() => []),
      ]);

      const activeRate = config.usdInrRate || DEFAULT_USD_INR_RATE;
      setExchangeRate(String(activeRate));
      setLastSyncedAt(diag?.lastSyncedAt || config.lastSyncedAt || null);
      if (diag) setDiagnostics(diag);

      const rows: PricingRow[] = allServices.map((s) => {
        const srvKey = getServiceServerKey(s.id, s.providerId);
        const { markupPercent: defaultPct, multiplier: mult } = getServerMarkupConfig(srvKey);
        const costINR = s.providerCost || Math.round((s.pricePer1000 / mult) * 100) / 100;
        const sellingPrice = s.pricePer1000 || 0;
        const profit = Math.round((sellingPrice - costINR) * 100) / 100;
        const marginPct = costINR > 0 ? Math.round((profit / costINR) * 100) : defaultPct;
        return {
          ...s,
          providerCost: costINR,
          pricePer1000: sellingPrice,
          expectedProfit: profit,
          grossMarginPercent: marginPct,
        };
      });

      setServices(rows);

      let rev = 0;
      let cost = 0;
      let ref = 0;
      for (const o of allOrders) {
        if (o.status === 'Completed' || o.status === 'Processing' || o.status === 'Pending') {
          rev += o.totalAmount || 0;
          const pCost =
            typeof o.providerCost === 'number' && o.providerCost > 0
              ? o.providerCost
              : Math.round(((o.totalAmount || 0) / 1.25) * 100) / 100;
          cost += pCost;
        } else if (o.status === 'Refunded') {
          ref += o.totalAmount || 0;
        }
      }

      setTotalRevenue(rev);
      setTotalProviderCosts(cost);
      setTotalRefunds(ref);
    } catch (err: any) {
      showToast('error', 'Failed to load pricing: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPricingData(false);
  }, []);

  const handleSaveAndRecalculate = async () => {
    const rateNum = parseFloat(exchangeRate);
    if (isNaN(rateNum) || rateNum <= 0) {
      showToast('warning', 'Please enter a valid positive USD-INR exchange rate (e.g. 95.00).');
      return;
    }

    if (
      !confirm(
        `Update USD-INR exchange rate to ₹${rateNum.toFixed(2)} and recalculate customer prices across all ${services.length.toLocaleString()} services?`
      )
    ) {
      return;
    }

    setSavingRate(true);
    try {
      const res = await recalculateAllServicesInDatabase(rateNum);
      if (!res.success) {
        throw new Error(res.error || 'Recalculation failed');
      }

      clearServicesCache();
      showToast(
        'success',
        `Exchange rate updated to ₹${rateNum.toFixed(2)}. Recalculated ${res.updatedCount.toLocaleString()} services.`
      );
      await fetchPricingData(true);
    } catch (err: any) {
      showToast('error', 'Recalculation failed: ' + err.message);
    } finally {
      setSavingRate(false);
    }
  };

  const handleSyncNotPanelRates = async () => {
    setSyncingRates(true);
    try {
      const idToken = user ? await user.getIdToken().catch(() => undefined) : undefined;
      const syncRes = await triggerServerCatalogSync(idToken);

      if (syncRes.serverSupported) {
        if (syncRes.success) {
          showToast('success', syncRes.message || 'Full NotPanel catalog synchronized.');
          await fetchPricingData(true);
          return;
        }
        throw new Error(syncRes.message || 'Server catalog sync failed');
      }

      // Static hosting fallback: recalculate all synced DB services cleanly without exposing API key
      const rateNum = parseFloat(exchangeRate) || DEFAULT_USD_INR_RATE;
      const recalc = await recalculateAllServicesInDatabase(rateNum);
      showToast(
        'info',
        `Recalculated ${recalc.updatedCount.toLocaleString()} synced DB services at ₹${rateNum.toFixed(2)}/USD. Run server sync (npm run sync:notpanel or Worker backend) to pull new upstream additions.`
      );
      await fetchPricingData(true);
    } catch (err: any) {
      showToast('error', 'Rate sync failed: ' + err.message);
    } finally {
      setSyncingRates(false);
    }
  };

  const estimatedGrossProfit = Math.max(0, totalRevenue - totalProviderCosts);

  const serverScopedServices = useMemo(() => {
    return services.filter(
      (s) => getServiceServerKey(s.id, s.providerId) === selectedServer
    );
  }, [services, selectedServer]);

  const platformOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of serverScopedServices) {
      counts.set(s.category, (counts.get(s.category) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [serverScopedServices]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return serverScopedServices.filter((s) => {
      if (platformFilter !== 'All' && s.category !== platformFilter) return false;
      if (!term) return true;
      return (
        s.name.toLowerCase().includes(term) ||
        s.category.toLowerCase().includes(term) ||
        (s.subCategory || '').toLowerCase().includes(term) ||
        (s.externalServiceId && s.externalServiceId.includes(term))
      );
    });
  }, [serverScopedServices, platformFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold text-white tracking-tight">
              Centralized Provider Pricing &amp; Diagnostics
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
              {services.length.toLocaleString()} Services · {platformOptions.length} Platforms
            </span>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            Full-catalog provider rate conversion (NotPanel USD, PrimeSMM INR &amp; SMMVault INR), markup rules, and live integration diagnostics.
          </p>
        </div>

        <button
          onClick={handleSyncNotPanelRates}
          disabled={syncingRates}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-bold text-xs shadow-lg shadow-amber-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncingRates ? 'animate-spin' : ''}`} />
          <span>{syncingRates ? 'Syncing Catalog...' : 'Sync All Provider Services'}</span>
        </button>
      </div>

      {/* ADMIN DIAGNOSTICS PANEL */}
      <div className="p-5 rounded-2xl bg-slate-900/80 border border-cyan-500/30 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-cyan-300 font-bold text-sm">
            <Activity className="w-4 h-4" />
            <span>Upstream API Integration Diagnostics</span>
          </div>
          <div className="flex items-center gap-2">
            {lastSyncedAt && (
              <span className="text-[11px] text-slate-400 font-mono">
                Last Sync: {formatDate(lastSyncedAt)}
              </span>
            )}
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                diagnostics?.syncStatus === 'healthy'
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : diagnostics?.syncStatus === 'error'
                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              }`}
            >
              Status: {diagnostics?.syncStatus === 'healthy' ? 'Healthy' : diagnostics?.syncStatus || 'Synced'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <div className="text-[11px] text-slate-400">Received from Providers</div>
            <div className="text-lg font-extrabold text-white mt-0.5 font-mono">
              {(diagnostics?.totalFromProvider ?? services.length).toLocaleString()}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <div className="text-[11px] text-slate-400">Saved in Database</div>
            <div className="text-lg font-extrabold text-cyan-400 mt-0.5 font-mono">
              {(diagnostics?.totalSavedInDb ?? services.length).toLocaleString()}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <div className="text-[11px] text-slate-400">Displayed on Website</div>
            <div className="text-lg font-extrabold text-emerald-400 mt-0.5 font-mono">
              {(diagnostics?.totalDisplayedOnWebsite ?? services.filter((s) => s.approved && s.active).length).toLocaleString()}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <div className="text-[11px] text-slate-400">Platforms / Categories</div>
            <div className="text-lg font-extrabold text-indigo-400 mt-0.5 font-mono">
              {diagnostics?.totalPlatformsDetected ?? platformOptions.length}{' '}
              <span className="text-xs text-slate-400 font-normal">
                ({diagnostics?.totalSubCategoriesDetected || 0} sub)
              </span>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <div className="text-[11px] text-slate-400">Missing Services / Cats</div>
            <div
              className={`text-lg font-extrabold mt-0.5 font-mono ${
                (diagnostics?.missingServicesCount || 0) === 0 &&
                (diagnostics?.missingCategories?.length || 0) === 0
                  ? 'text-emerald-400'
                  : 'text-rose-400'
              }`}
            >
              {diagnostics?.missingServicesCount ?? 0} / {diagnostics?.missingCategories?.length ?? 0}
            </div>
          </div>
        </div>

        {diagnostics?.apiErrors && diagnostics.apiErrors.length > 0 && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>API / Sync Warnings</span>
            </div>
            {diagnostics.apiErrors.map((err, idx) => (
              <div key={idx} className="font-mono text-[11px]">
                • {err}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* PROFIT RULE BANNER */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 via-slate-900 to-slate-900 border border-amber-500/30 text-xs space-y-1.5">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
          <TrendingUp className="w-4 h-4" />
          <span>
            Active Platform Pricing Rules: Server 1 = Cost × 1.25 (+25%) · Server 2 = Cost × 1.30 (+30%) · Server 3 = Cost × 1.45 (+45%)
          </span>
        </div>
        <p className="text-slate-300 leading-relaxed text-xs">
          Server 1 USD rates are converted to INR and marked up by 25% (<code className="text-amber-300">× 1.25</code>). Server 2 INR rates are marked up by 30% commission (<code className="text-emerald-300">× 1.30</code>). Server 3 INR rates are marked up by 45% commission (<code className="text-fuchsia-300">× 1.45</code>), rounded upward (<code className="text-amber-300">Math.ceil</code> to 2 decimal places) to prevent losses.
        </p>
      </div>

      {/* Aggregate Financial Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] font-medium text-slate-400">Total Customer Revenue</div>
          <div className="text-xl font-bold text-white mt-1">{formatCurrency(totalRevenue, 'INR')}</div>
          <div className="text-[10px] text-slate-500 mt-1">From completed & processing orders</div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] font-medium text-slate-400">Direct Provider Costs (COGS)</div>
          <div className="text-xl font-bold text-rose-400 mt-1">{formatCurrency(totalProviderCosts, 'INR')}</div>
          <div className="text-[10px] text-slate-500 mt-1">Locked at order acceptance</div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] font-medium text-slate-400">Realized Gross Profit</div>
          <div className="text-xl font-bold text-emerald-400 mt-1">{formatCurrency(estimatedGrossProfit, 'INR')}</div>
          <div className="text-[10px] text-emerald-400 font-semibold mt-1">
            {totalRevenue > 0
              ? `+${Math.round((estimatedGrossProfit / (totalProviderCosts || 1)) * 100)}% on cost`
              : '+25% Target'}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] font-medium text-slate-400">Total Refunds Issued</div>
          <div className="text-xl font-bold text-purple-400 mt-1">{formatCurrency(totalRefunds, 'INR')}</div>
          <div className="text-[10px] text-slate-500 mt-1">Returned to customer wallets</div>
        </div>
      </div>

      {/* Currency Exchange Rate & Centralized Recalculation Tool */}
      <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-400" />
            <span>USD to INR Exchange Rate Configuration</span>
          </h2>
          <span className="text-xs text-slate-400 font-mono">
            Recalculates all {services.length.toLocaleString()} services automatically
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3 text-xs">
          <div className="flex items-center gap-2 bg-slate-950 px-3.5 py-2.5 rounded-xl border border-slate-800">
            <span className="text-slate-400 font-medium">1 USD = ₹</span>
            <input
              type="number"
              step="0.01"
              value={exchangeRate}
              onChange={(e) => setExchangeRate(e.target.value)}
              placeholder="e.g. 95.00"
              className="bg-transparent text-white font-bold w-28 focus:outline-none text-sm"
            />
          </div>

          <button
            onClick={handleSaveAndRecalculate}
            disabled={savingRate}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-lg shadow-emerald-600/20 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingRate ? 'Recalculating Prices...' : 'Save & Recalculate All Prices'}</span>
          </button>
        </div>
      </div>

      {/* Search & Platform Filter */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search services by title, platform, sub-category, or NotPanel ID..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
          />
        </div>
        <div className="inline-flex items-center rounded-xl bg-slate-900 border border-slate-800 p-1 flex-shrink-0">
          <button
            type="button"
            onClick={() => {
              setSelectedServer('server1');
              setPlatformFilter('All');
              setCurrentPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              selectedServer === 'server1'
                ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Server 1 ({services.filter((s) => getServiceServerKey(s.id, s.providerId) === 'server1').length.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedServer('server2');
              setPlatformFilter('All');
              setCurrentPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              selectedServer === 'server2'
                ? 'bg-gradient-to-r from-emerald-600 to-cyan-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Server 2 ({services.filter((s) => getServiceServerKey(s.id, s.providerId) === 'server2').length.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedServer('server3');
              setPlatformFilter('All');
              setCurrentPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              selectedServer === 'server3'
                ? 'bg-gradient-to-r from-fuchsia-600 to-amber-500 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Server 3 ({services.filter((s) => getServiceServerKey(s.id, s.providerId) === 'server3').length.toLocaleString()})
          </button>
        </div>
        <select
          value={platformFilter}
          onChange={(e) => {
            setPlatformFilter(e.target.value);
            setCurrentPage(1);
          }}
          className="w-full sm:w-64 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-amber-500/50"
        >
          <option value="All">All Platforms ({serverScopedServices.length.toLocaleString()})</option>
          {platformOptions.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name} ({p.count.toLocaleString()})
            </option>
          ))}
        </select>
      </div>

      {/* Services Centralized Pricing Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5">Service</th>
                <th className="px-5 py-3.5">Platform</th>
                <th className="px-5 py-3.5 font-mono">Provider ID</th>
                <th className="px-5 py-3.5 font-mono">Base Rate / 1K</th>
                <th className="px-5 py-3.5 font-mono">Provider Cost (INR)</th>
                <th className="px-5 py-3.5 font-mono text-emerald-400">Selling Price (INR)</th>
                <th className="px-5 py-3.5 font-mono text-amber-400">Profit</th>
                <th className="px-5 py-3.5 text-right">Rule</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                    Loading pricing analysis...
                  </td>
                </tr>
              ) : paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                    No services found.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="px-5 py-3.5 font-medium text-white max-w-[260px]">
                      <div className="flex items-center gap-2.5">
                        <PlatformLogo platform={s.category} size="xs" />
                        <div className="min-w-0">
                          <div className="truncate">{s.name}</div>
                          {s.subCategory && (
                            <div className="text-[11px] text-slate-400 truncate">{s.subCategory}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-300">{s.category}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-cyan-400">
                      {s.externalServiceId || '—'}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-slate-300 text-xs">
                      {s.providerCurrency === 'INR'
                        ? `₹${s.providerCost.toFixed(2)} INR`
                        : s.providerRateUSD !== undefined
                        ? `$${s.providerRateUSD.toFixed(4)} USD`
                        : '—'}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-slate-300 text-xs">
                      {formatCurrency(s.providerCost, 'INR')}
                    </td>
                    <td className="px-5 py-3.5 font-bold font-mono text-emerald-400 text-sm">
                      {formatCurrency(s.pricePer1000, 'INR')}
                    </td>
                    <td className="px-5 py-3.5 font-mono font-semibold text-amber-400 text-xs">
                      +{formatCurrency(s.expectedProfit || 0, 'INR')}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        <CheckCircle2 className="w-3 h-3" />
                        {(() => {
                          const srvKey = getServiceServerKey(s.id, s.providerId);
                          return srvKey === 'server3'
                            ? 'Cost × 1.45'
                            : srvKey === 'server2'
                            ? 'Cost × 1.30'
                            : 'Cost × 1.25';
                        })()}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Table Pagination */}
        {totalPages > 1 && (
          <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/40 flex items-center justify-between text-xs text-slate-400">
            <span>
              Showing {((safePage - 1) * PAGE_SIZE + 1).toLocaleString()}–
              {Math.min(safePage * PAGE_SIZE, filtered.length).toLocaleString()} of{' '}
              {filtered.length.toLocaleString()} (Page {safePage}/{totalPages})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white cursor-pointer inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white cursor-pointer inline-flex items-center gap-1"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
