import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import {
  PlusCircle,
  Wallet,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Layers,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency } from '../../lib/formatters';
import { TableSkeleton } from '../../components/dashboard/LoadingSkeleton';
import { fetchApprovedServices, getCachedApprovedServices } from '../../lib/servicesManager';
import {
  calculateOrderPricing,
  calculateOrderPricingFromINR,
  getPricingConfig,
  DEFAULT_USD_INR_RATE,
} from '../../lib/pricing';
import type { ServiceDoc, WalletDoc } from '../../types/dashboard';

export const NewOrderPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const preselectedId = searchParams.get('serviceId') || '';

  const initialCached = getCachedApprovedServices();
  const initialPre =
    initialCached && initialCached.length > 0
      ? initialCached.find((s) => s.id === preselectedId) || initialCached[0]
      : null;

  const [services, setServices] = useState<ServiceDoc[]>(initialCached || []);
  const [walletBalance, setWalletBalance] = useState(0);
  const [loading, setLoading] = useState(!initialCached);
  const [submitting, setSubmitting] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState(initialPre?.category || '');
  const [selectedServiceId, setSelectedServiceId] = useState(initialPre?.id || '');
  const [target, setTarget] = useState('');
  const [quantity, setQuantity] = useState<string>(initialPre ? String(initialPre.minQuantity) : '');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const [exchangeRate, setExchangeRate] = useState<number>(DEFAULT_USD_INR_RATE);
  const [serviceSearch, setServiceSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadOrderForm() {
      if (!user) return;
      if (!getCachedApprovedServices()) {
        setLoading(true);
      }
      setError(null);
      try {
        const walletTimeout = Promise.race([
          getDoc(doc(db, 'wallets', user.uid)),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
        ]).catch(() => null);

        const [loadedServices, walletSnap, pricingConfig] = await Promise.all([
          fetchApprovedServices(),
          walletTimeout,
          getPricingConfig().catch(() => ({ usdInrRate: DEFAULT_USD_INR_RATE })),
        ]);

        if (!active) return;
        setServices(loadedServices);
        if (pricingConfig?.usdInrRate) {
          setExchangeRate(pricingConfig.usdInrRate);
        }

        if (walletSnap && walletSnap.exists()) {
          const w = walletSnap.data() as WalletDoc;
          setWalletBalance(Number(w.availableBalance || 0));
        }

        if (loadedServices.length > 0) {
          const pre = loadedServices.find((s) => s.id === preselectedId) || loadedServices[0];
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

  const categoryStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of services) {
      counts.set(s.category, (counts.get(s.category) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [services]);

  const categoryServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    return services.filter((s) => {
      if (s.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.subCategory || '').toLowerCase().includes(q) ||
        (s.externalServiceId || '').toLowerCase().includes(q)
      );
    });
  }, [services, selectedCategory, serviceSearch]);

  const currentService = services.find((s) => s.id === selectedServiceId) || null;

  const qtyNum = Number(quantity) || 0;

  // Centralized Pricing Rule: Selling Price = Provider Cost × 1.25 (rounded UP to 2 decimal places)
  const orderPricing = currentService
    ? (currentService.providerRateUSD
        ? calculateOrderPricing(currentService.providerRateUSD, qtyNum, exchangeRate)
        : calculateOrderPricingFromINR(
            currentService.providerCost || (currentService.pricePer1000 / 1.25),
            qtyNum,
            0,
            exchangeRate
          ))
    : null;

  const estimatedTotal = orderPricing ? orderPricing.sellingPrice : 0;

  const handleCategoryChange = (cat: string) => {
    setSelectedCategory(cat);
    setServiceSearch('');
    const first = services.find((s) => s.category === cat);
    if (first) {
      setSelectedServiceId(first.id);
      setQuantity(String(first.minQuantity));
    }
  };

  const handleServiceChange = (id: string) => {
    setSelectedServiceId(id);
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
      setError('Insufficient wallet balance. Please add funds before placing this order.');
      return;
    }

    setSubmitting(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/orders/create', {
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
        remainingBalance?: number;
      };

      if (!res.ok) {
        throw new Error(data.error || 'Failed to place order.');
      }

      if (typeof data.remainingBalance === 'number') {
        setWalletBalance(data.remainingBalance);
      }
      setSuccessMsg(`Order ${data.orderId || ''} placed successfully!`);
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
          Once an administrator approves and activates services in Firestore, they will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Place a New Order</h2>
        <p className="text-xs sm:text-sm text-slate-400">
          Select an approved service, specify your target details, and confirm.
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
        className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6 sm:p-8 space-y-5"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">
            Select Platform / Category ({categoryStats.length} available)
          </label>
          <select
            value={selectedCategory}
            onChange={(e) => handleCategoryChange(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 text-sm text-white focus:outline-none"
          >
            {categoryStats.map((cat) => (
              <option key={cat.name} value={cat.name}>
                {cat.name} ({cat.count.toLocaleString()} services)
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-slate-300">
              Select Service ({categoryServices.length.toLocaleString()})
            </label>
            <input
              type="text"
              value={serviceSearch}
              onChange={(e) => {
                const val = e.target.value;
                setServiceSearch(val);
                const q = val.trim().toLowerCase();
                const firstMatch = services.find(
                  (s) =>
                    s.category === selectedCategory &&
                    (!q ||
                      s.name.toLowerCase().includes(q) ||
                      (s.subCategory || '').toLowerCase().includes(q) ||
                      (s.externalServiceId || '').toLowerCase().includes(q))
                );
                if (firstMatch) {
                  setSelectedServiceId(firstMatch.id);
                  setQuantity(String(firstMatch.minQuantity));
                }
              }}
              placeholder="Filter services in this platform..."
              className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 focus:border-cyan-500 text-xs text-white placeholder-slate-500 focus:outline-none w-52"
            />
          </div>
          <select
            value={selectedServiceId}
            onChange={(e) => handleServiceChange(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 text-sm text-white focus:outline-none"
          >
            {categoryServices.map((svc) => (
              <option key={svc.id} value={svc.id}>
                {svc.externalServiceId ? `#${svc.externalServiceId} · ` : ''}
                {svc.name} — {formatCurrency(svc.pricePer1000)} / 1,000
              </option>
            ))}
          </select>
          {currentService && (
            <p className="text-xs text-slate-400 mt-1.5">{currentService.description}</p>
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
    </div>
  );
};
