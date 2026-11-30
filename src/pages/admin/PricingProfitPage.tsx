import React, { useEffect, useState } from 'react';
import {
  Percent,
  Search,
  HelpCircle,
  Edit2,
} from 'lucide-react';
import {
  collection,
  getDocs,
  doc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { formatCurrency } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';
import { fetchApprovedServices } from '../../lib/servicesManager';
import type { ServiceDoc } from '../../types/dashboard';

interface PricingRow extends ServiceDoc {
  providerCost?: number;
  grossMargin?: number;
  grossMarginPercent?: number;
}

export const PricingProfitPage: React.FC = () => {
  const [services, setServices] = useState<PricingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Bulk Markup Controls
  const [markupType, setMarkupType] = useState<'percent' | 'fixed'>('percent');
  const [markupValue, setMarkupValue] = useState('30');
  const [applyingBulk, setApplyingBulk] = useState(false);

  // Financial aggregates
  const [totalRevenue, setTotalRevenue] = useState(0);
  const [totalProviderCosts, setTotalProviderCosts] = useState(0);
  const [totalRefunds, setTotalRefunds] = useState(0);

  const { showToast } = useToast();

  const fetchPricingData = async () => {
    setLoading(true);
    try {
      // 1. Fetch Services
      const sSnap = await getDocs(collection(db, 'services'));
      const rows: PricingRow[] = [];

      sSnap.forEach((d) => {
        const s = { id: d.id, ...d.data() } as PricingRow;
        // Default baseline provider cost estimate if not present
        const pCost = s.providerCost ?? Math.round(s.pricePer1000 * 0.6 * 100) / 100;
        const gMargin = Math.round((s.pricePer1000 - pCost) * 100) / 100;
        const gMarginPct = pCost > 0 ? Math.round((gMargin / s.pricePer1000) * 100) : 100;

        rows.push({
          ...s,
          providerCost: pCost,
          grossMargin: gMargin,
          grossMarginPercent: gMarginPct,
        });
      });

      if (rows.length === 0) {
        const fallback = await fetchApprovedServices();
        fallback.forEach((s) => {
          const pCost = s.providerCost ?? Math.round(s.pricePer1000 * 0.5 * 100) / 100;
          const gMargin = Math.round((s.pricePer1000 - pCost) * 100) / 100;
          const gMarginPct = pCost > 0 ? Math.round((gMargin / s.pricePer1000) * 100) : 100;
          rows.push({
            ...s,
            providerCost: pCost,
            grossMargin: gMargin,
            grossMarginPercent: gMarginPct,
          });
        });
      }
      setServices(rows);

      // 2. Fetch Orders for Revenue and Provider Cost aggregates
      const oSnap = await getDocs(collection(db, 'orders'));
      let rev = 0;
      let cost = 0;
      let ref = 0;

      oSnap.forEach((d) => {
        const o = d.data();
        if (o.status === 'Completed' || o.status === 'Processing') {
          rev += o.totalAmount || 0;
          cost += (o.providerCost || (o.totalAmount || 0) * 0.6);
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

  const handleApplyBulkMarkup = async () => {
    const val = parseFloat(markupValue);
    if (isNaN(val) || val <= 0) {
      showToast('warning', 'Please enter a valid positive markup value.');
      return;
    }
    if (
      !confirm(
        `Apply ${markupType === 'percent' ? `${val}%` : `+₹${val}`} markup on all active services?`
      )
    ) {
      return;
    }

    setApplyingBulk(true);
    try {
      for (const s of services) {
        const cost = s.providerCost || 50;
        let newPrice = s.pricePer1000;
        if (markupType === 'percent') {
          newPrice = Math.round(cost * (1 + val / 100) * 100) / 100;
        } else {
          newPrice = Math.round((cost + val) * 100) / 100;
        }

        await updateDoc(doc(db, 'services', s.id), {
          pricePer1000: newPrice,
          updatedAt: serverTimestamp(),
        });
      }

      showToast('success', 'Bulk price markup successfully applied to all services.');
      fetchPricingData();
    } catch (err: any) {
      showToast('error', 'Bulk update failed: ' + err.message);
    } finally {
      setApplyingBulk(false);
    }
  };

  const handleSinglePriceUpdate = async (id: string, newPrice: number) => {
    try {
      await updateDoc(doc(db, 'services', id), {
        pricePer1000: newPrice,
        updatedAt: serverTimestamp(),
      });
      showToast('success', 'Price updated.');
      fetchPricingData();
    } catch (err: any) {
      showToast('error', 'Price update failed: ' + err.message);
    }
  };

  const estimatedGrossMargin = Math.max(0, totalRevenue - totalProviderCosts);

  const filtered = services.filter((s) => {
    const term = search.toLowerCase();
    return s.name.toLowerCase().includes(term) || s.category.toLowerCase().includes(term);
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Pricing & Gross Margin Analysis</h1>
        <p className="text-sm text-slate-400">
          Configure service markups, analyze provider unit costs, and evaluate platform gross margin
        </p>
      </div>

      {/* Financial Definitions Clarity Box */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-amber-500/30 text-xs space-y-2">
        <div className="flex items-center gap-2 text-amber-400 font-bold">
          <HelpCircle className="w-4 h-4" />
          <span>Accounting Principle: Gross Margin vs Net Profit</span>
        </div>
        <p className="text-slate-300 leading-relaxed">
          <strong>Gross Margin</strong> = Customer Order Revenue minus Direct Provider Fulfillment Cost. It measures product markup before overheads.
          <br />
          <strong>Net Profit</strong> accounts for infrastructure hosting, payment gateway processing fees, operational staff, and corporate taxes. <em>Do not conflate Gross Margin with Net Profit.</em>
        </p>
      </div>

      {/* Aggregate Financial Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] font-medium text-slate-400">Total Order Revenue</div>
          <div className="text-xl font-bold text-white mt-1">{formatCurrency(totalRevenue, 'INR')}</div>
          <div className="text-[10px] text-slate-500 mt-1">From fulfilled & processing orders</div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] font-medium text-slate-400">Direct Provider Costs</div>
          <div className="text-xl font-bold text-rose-400 mt-1">{formatCurrency(totalProviderCosts, 'INR')}</div>
          <div className="text-[10px] text-slate-500 mt-1">Cost of Goods Sold (COGS)</div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] font-medium text-slate-400">Estimated Gross Margin</div>
          <div className="text-xl font-bold text-amber-400 mt-1">{formatCurrency(estimatedGrossMargin, 'INR')}</div>
          <div className="text-[10px] text-emerald-400 font-semibold mt-1">
            {totalRevenue > 0 ? `${Math.round((estimatedGrossMargin / totalRevenue) * 100)}% Gross Margin` : '—'}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] font-medium text-slate-400">Total Refunds Issued</div>
          <div className="text-xl font-bold text-purple-400 mt-1">{formatCurrency(totalRefunds, 'INR')}</div>
          <div className="text-[10px] text-slate-500 mt-1">Returned to customer wallets</div>
        </div>
      </div>

      {/* Bulk Markup Tool */}
      <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
          <Percent className="w-4 h-4 text-amber-400" />
          <span>Bulk Markup Strategy Tool</span>
        </h2>
        <div className="flex flex-col sm:flex-row items-center gap-3 text-xs">
          <select
            value={markupType}
            onChange={(e: any) => setMarkupType(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-medium focus:outline-none"
          >
            <option value="percent">Percentage Markup (%)</option>
            <option value="fixed">Fixed Margin Addition (₹)</option>
          </select>

          <input
            type="number"
            value={markupValue}
            onChange={(e) => setMarkupValue(e.target.value)}
            placeholder={markupType === 'percent' ? 'e.g. 40' : 'e.g. 35.00'}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-bold w-36 focus:outline-none"
          />

          <button
            onClick={handleApplyBulkMarkup}
            disabled={applyingBulk}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold hover:brightness-110 transition-all cursor-pointer"
          >
            {applyingBulk ? 'Applying Changes...' : 'Apply Markup to All Services'}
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
          placeholder="Search services by title or category..."
          className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none"
        />
      </div>

      {/* Services Pricing Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5">Service</th>
                <th className="px-5 py-3.5">Category</th>
                <th className="px-5 py-3.5">Provider Cost / 1K</th>
                <th className="px-5 py-3.5">Customer Price / 1K</th>
                <th className="px-5 py-3.5">Est. Gross Margin</th>
                <th className="px-5 py-3.5">Margin %</th>
                <th className="px-5 py-3.5 text-right">Quick Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    Loading pricing analysis...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    No services found.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="px-5 py-3.5 font-medium text-white max-w-[220px] truncate">
                      {s.name}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-400">{s.category}</td>
                    <td className="px-5 py-3.5 font-mono text-slate-400 text-xs">
                      {formatCurrency(s.providerCost || 0, 'INR')}
                    </td>
                    <td className="px-5 py-3.5 font-bold font-mono text-emerald-400">
                      {formatCurrency(s.pricePer1000, 'INR')}
                    </td>
                    <td className="px-5 py-3.5 font-mono font-semibold text-amber-400 text-xs">
                      +{formatCurrency(s.grossMargin || 0, 'INR')}
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      <span className="px-2 py-0.5 rounded-full font-bold bg-amber-500/10 text-amber-300">
                        {s.grossMarginPercent}%
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => {
                          const val = prompt(`Set new customer selling price for "${s.name}":`, String(s.pricePer1000));
                          if (val !== null) {
                            const p = parseFloat(val);
                            if (!isNaN(p) && p > 0) {
                              handleSinglePriceUpdate(s.id, p);
                            }
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
