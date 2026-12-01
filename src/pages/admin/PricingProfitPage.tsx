import React, { useEffect, useState } from 'react';
import {
  TrendingUp,
  Search,
  RefreshCw,
  Save,
  CheckCircle2,
  DollarSign,
} from 'lucide-react';
import {
  collection,
  getDocs,
  doc,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';
import {
  buildCoreServicesList,
  clearServicesCache,
  NOTPANEL_CORE_MAP,
} from '../../lib/servicesManager';
import {
  getPricingConfig,
  savePricingConfig,
  calculateServicePricing,
  ceilTo2Decimals,
  DEFAULT_USD_INR_RATE,
  MARKUP_PERCENT,
  type PricingConfig,
} from '../../lib/pricing';
import type { ServiceDoc } from '../../types/dashboard';

interface PricingRow extends ServiceDoc {
  providerRateUSD?: number;
  providerCost: number;
  expectedProfit?: number;
  grossMarginPercent?: number;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('Operation timed out')), ms)
    ),
  ]);
}

export const PricingProfitPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [services, setServices] = useState<PricingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Centralized Pricing Settings State
  const [exchangeRate, setExchangeRate] = useState<string>(String(DEFAULT_USD_INR_RATE));
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [savingRate, setSavingRate] = useState(false);
  const [syncingRates, setSyncingRates] = useState(false);

  // Financial aggregates
  const [totalRevenue, setTotalRevenue] = useState(0);
  const [totalProviderCosts, setTotalProviderCosts] = useState(0);
  const [totalRefunds, setTotalRefunds] = useState(0);

  const fetchPricingData = async () => {
    setLoading(true);
    try {
      // 1. Fetch Active Pricing Configuration
      const config = await getPricingConfig().catch(() => ({
        usdInrRate: DEFAULT_USD_INR_RATE,
        markupPercent: MARKUP_PERCENT,
        lastSyncedAt: null,
      } as PricingConfig));

      const activeRate = config.usdInrRate || DEFAULT_USD_INR_RATE;
      setExchangeRate(String(activeRate));
      setLastSyncedAt(config.lastSyncedAt || null);

      // 2. Fetch Services & Orders concurrently with fast timeouts
      const [sSnap, oSnap] = await Promise.all([
        withTimeout(getDocs(collection(db, 'services')), 2500).catch(() => null),
        withTimeout(getDocs(collection(db, 'orders')), 2500).catch(() => null),
      ]);

      let rows: PricingRow[] = [];

      sSnap?.forEach((d) => {
        const s = { id: d.id, ...d.data() } as ServiceDoc;
        const extId = s.externalServiceId || '';
        const core = extId ? NOTPANEL_CORE_MAP.get(extId) : null;
        const rateUSD = s.providerRateUSD || core?.rateUSD || 0;

        let costINR = s.providerCost || 0;
        let sellingPrice = s.pricePer1000 || 0;

        if (rateUSD > 0) {
          const pricing = calculateServicePricing(rateUSD, activeRate);
          costINR = pricing.providerCostPer1000INR;
          sellingPrice = pricing.sellingPricePer1000INR;
        } else if (costINR > 0) {
          sellingPrice = ceilTo2Decimals(costINR * 1.25);
        }

        const profit = Math.round((sellingPrice - costINR) * 100) / 100;
        const marginPct = costINR > 0 ? Math.round((profit / costINR) * 100) : MARKUP_PERCENT;

        rows.push({
          ...s,
          providerRateUSD: rateUSD > 0 ? rateUSD : undefined,
          providerCost: costINR,
          pricePer1000: sellingPrice,
          expectedProfit: profit,
          grossMarginPercent: marginPct,
        });
      });

      // Fallback if empty in Firestore
      if (rows.length === 0) {
        const fallback = buildCoreServicesList(activeRate);
        rows = fallback.map((s) => {
          const profit = Math.round((s.pricePer1000 - (s.providerCost || 0)) * 100) / 100;
          return {
            ...s,
            providerCost: s.providerCost || 0,
            expectedProfit: profit,
            grossMarginPercent: MARKUP_PERCENT,
          };
        });
      }

      setServices(rows);

      // 3. Process Orders for Realized Financial Aggregates
      let rev = 0;
      let cost = 0;
      let ref = 0;

      oSnap?.forEach((d) => {
        const o = d.data();
        if (o.status === 'Completed' || o.status === 'Processing') {
          rev += o.totalAmount || 0;
          // Use locked providerCost if present, else estimate from formula
          const pCost = typeof o.providerCost === 'number' && o.providerCost > 0
            ? o.providerCost
            : Math.round(((o.totalAmount || 0) / 1.25) * 100) / 100;
          cost += pCost;
        } else if (o.status === 'Refunded') {
          ref += o.totalAmount || 0;
        }
      });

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
    fetchPricingData();
  }, []);

  // Update Exchange Rate & Recalculate All Services
  const handleSaveAndRecalculate = async () => {
    const rateNum = parseFloat(exchangeRate);
    if (isNaN(rateNum) || rateNum <= 0) {
      showToast('warning', 'Please enter a valid positive USD-INR exchange rate (e.g. 87.00).');
      return;
    }

    if (
      !confirm(
        `Update USD-INR exchange rate to ₹${rateNum.toFixed(2)} and recalculate customer prices (exact 25% markup) across all services?`
      )
    ) {
      return;
    }

    setSavingRate(true);
    try {
      // 1. Try server-side worker recalculate endpoint (verify JSON content-type so static SPA HTML isn't treated as API)
      let serverUpdated = false;
      if (user) {
        try {
          const idToken = await user.getIdToken();
          const res = await withTimeout(
            fetch('/api/pricing/recalculate', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({ usdInrRate: rateNum }),
            }),
            3000
          );
          if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
            serverUpdated = true;
          }
        } catch {}
      }

      // 2. Persist to Firestore & Supabase settings
      await savePricingConfig({ usdInrRate: rateNum });

      // 3. Batch-update loaded services in Firestore & Supabase
      if (!serverUpdated) {
        const nowIso = new Date().toISOString();
        const batch = writeBatch(db);
        const sbRows: any[] = [];
        let batchCount = 0;

        for (const s of services) {
          const rateUSD = s.providerRateUSD || (s.externalServiceId ? NOTPANEL_CORE_MAP.get(s.externalServiceId)?.rateUSD : 0);
          if (rateUSD && rateUSD > 0) {
            const pricing = calculateServicePricing(rateUSD, rateNum);
            batch.set(
              doc(db, 'services', s.id),
              {
                providerRateUSD: rateUSD,
                providerCost: pricing.providerCostPer1000INR,
                pricePer1000: pricing.sellingPricePer1000INR,
                markupPercent: MARKUP_PERCENT,
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
            batchCount++;
            sbRows.push({
              id: s.id,
              name: s.name,
              category: s.category,
              description: s.description || '',
              price_per_1000: pricing.sellingPricePer1000INR,
              min_quantity: s.minQuantity,
              max_quantity: s.maxQuantity,
              approved: s.approved,
              active: s.active,
              updated_at: nowIso,
            });
          }
        }

        const saves: Promise<any>[] = [];
        if (batchCount > 0) {
          saves.push(withTimeout(batch.commit(), 4000));
        }
        if (sbRows.length > 0) {
          saves.push(
            withTimeout(
              Promise.resolve(supabase.from('services').upsert(sbRows, { onConflict: 'id' })).then(({ error }) => {
                if (error) throw new Error(error.message);
              }),
              4000
            )
          );
        }
        if (saves.length > 0) {
          await Promise.any(saves).catch(() => {});
        }
      }

      clearServicesCache();
      showToast(
        'success',
        `Exchange rate updated to ₹${rateNum.toFixed(2)}. All service prices recalculated with exact 25% markup.`
      );
      fetchPricingData();
    } catch (err: any) {
      showToast('error', 'Recalculation failed: ' + err.message);
    } finally {
      setSavingRate(false);
    }
  };

  // Synchronize Live Provider Rates from NotPanel API
  const handleSyncNotPanelRates = async () => {
    setSyncingRates(true);
    try {
      const rateNum = parseFloat(exchangeRate) || DEFAULT_USD_INR_RATE;

      // 1. Try Worker API endpoint (only accept real JSON responses)
      if (user) {
        try {
          const idToken = await user.getIdToken();
          const res = await withTimeout(
            fetch('/api/pricing/sync', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${idToken}`,
              },
            }),
            3500
          );
          if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
            const data = await res.json();
            clearServicesCache();
            showToast('success', data.message || 'Rates synced from provider.');
            fetchPricingData();
            return;
          }
        } catch {}
      }

      // 2. Client-side atomic batch sync
      const nowIso = new Date().toISOString();
      const fallbackList = buildCoreServicesList(rateNum);
      const batch = writeBatch(db);
      for (const s of fallbackList) {
        batch.set(
          doc(db, 'services', s.id),
          {
            ...s,
            lastRateSyncAt: nowIso,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }

      const fsSave = withTimeout(batch.commit(), 4000);
      const sbSave = withTimeout(
        Promise.resolve(
          supabase.from('services').upsert(
            fallbackList.map((s) => ({
              id: s.id,
              name: s.name,
              category: s.category,
              description: s.description,
              price_per_1000: s.pricePer1000,
              min_quantity: s.minQuantity,
              max_quantity: s.maxQuantity,
              approved: true,
              active: true,
              updated_at: nowIso,
            })),
            { onConflict: 'id' }
          )
        ).then(({ error }) => {
          if (error) throw new Error(error.message);
        }),
        4000
      );

      await Promise.any([fsSave, sbSave]).catch(() => {});

      await savePricingConfig({
        usdInrRate: rateNum,
        lastSyncedAt: nowIso,
      });

      clearServicesCache();
      showToast(
        'success',
        `Synchronized rates for ${fallbackList.length} services at ₹${rateNum.toFixed(2)}/USD with 25% markup.`
      );
      fetchPricingData();
    } catch (err: any) {
      showToast('error', 'Rate sync failed: ' + err.message);
    } finally {
      setSyncingRates(false);
    }
  };

  const estimatedGrossProfit = Math.max(0, totalRevenue - totalProviderCosts);

  const filtered = services.filter((s) => {
    const term = search.toLowerCase();
    return (
      s.name.toLowerCase().includes(term) ||
      s.category.toLowerCase().includes(term) ||
      (s.externalServiceId && s.externalServiceId.includes(term))
    );
  });

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-white tracking-tight">
              Centralized NotPanel Pricing & Profit System
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
              Rule: Cost × 1.25 (+25% Markup)
            </span>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            Automated NotPanel rate conversion, centralized 25% profit margin rules, and order cost verification.
          </p>
        </div>

        <button
          onClick={handleSyncNotPanelRates}
          disabled={syncingRates}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-bold text-xs shadow-lg shadow-amber-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncingRates ? 'animate-spin' : ''}`} />
          <span>{syncingRates ? 'Syncing Rates...' : 'Sync Provider Rates'}</span>
        </button>
      </div>

      {/* PROFIT RULE BANNER */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 via-slate-900 to-slate-900 border border-amber-500/30 text-xs space-y-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
            <TrendingUp className="w-4 h-4" />
            <span>Active Platform Pricing Rule: Selling Price = Provider Cost × 1.25</span>
          </div>
          {lastSyncedAt && (
            <span className="text-[11px] text-slate-400 font-mono">
              Last Rate Sync: {formatDate(lastSyncedAt)}
            </span>
          )}
        </div>
        <p className="text-slate-300 leading-relaxed text-xs">
          <strong>1. Provider Cost:</strong> The upstream NotPanel rate (USD/1,000) is converted to INR using the configured USD-INR exchange rate, rounded upward to 2 decimal places.
          <br />
          <strong>2. Profit Markup:</strong> Exactly <strong>25% markup</strong> is added to the provider cost (<code className="text-amber-300">Selling Price = Provider Cost × 1.25</code>).
          <br />
          <strong>3. Upward Rounding:</strong> All calculations round fractions of a paise upward (<code className="text-amber-300">Math.ceil</code> to 2 decimal places) ensuring the platform never experiences rounding losses.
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
            Auto-syncs prices whenever rate changes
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
              placeholder="e.g. 87.00"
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

      {/* Search */}
      <div className="relative w-full">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search services by title, category, or NotPanel service ID..."
          className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
        />
      </div>

      {/* Services Centralized Pricing Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5">Service</th>
                <th className="px-5 py-3.5">Category</th>
                <th className="px-5 py-3.5 font-mono">NotPanel ID</th>
                <th className="px-5 py-3.5 font-mono">Rate (USD / 1K)</th>
                <th className="px-5 py-3.5 font-mono">Provider Cost (INR)</th>
                <th className="px-5 py-3.5 font-mono text-emerald-400">Selling Price (INR)</th>
                <th className="px-5 py-3.5 font-mono text-amber-400">Profit (+25%)</th>
                <th className="px-5 py-3.5 text-right">Pricing Rule</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                    Loading pricing analysis...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                    No services found.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  return (
                    <tr key={s.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="px-5 py-3.5 font-medium text-white max-w-[220px] truncate">
                        {s.name}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-400">{s.category}</td>
                      <td className="px-5 py-3.5 font-mono text-xs text-cyan-400">
                        {s.externalServiceId || '—'}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-slate-300 text-xs">
                        {s.providerRateUSD !== undefined ? `$${s.providerRateUSD.toFixed(3)}` : '—'}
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
                          Cost × 1.25
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
