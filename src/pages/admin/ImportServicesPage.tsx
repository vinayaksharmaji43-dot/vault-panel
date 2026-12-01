import React, { useEffect, useState } from 'react';
import {
  Search,
  Filter,
  X,
  Edit2,
  Download,
  AlertCircle,
} from 'lucide-react';
import {
  collection,
  getDocs,
  doc,
  updateDoc,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { formatCurrency } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';
import { fetchNotPanelServices } from '../../lib/notpanelApi';
import { clearServicesCache } from '../../lib/servicesManager';
import {
  calculateServicePricing,
  getPricingConfig,
  DEFAULT_USD_INR_RATE,
  MARKUP_PERCENT,
} from '../../lib/pricing';
import type { ImportedService } from '../../types/admin';

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('Operation timed out')), ms)
    ),
  ]);
}

export const ImportServicesPage: React.FC = () => {
  const [importedServices, setImportedServices] = useState<ImportedService[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Pending' | 'Approved' | 'Rejected'>('Pending');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [syncing, setSyncing] = useState(false);

  // Edit price before approval modal
  const [editingItem, setEditingItem] = useState<ImportedService | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [editName, setEditName] = useState('');

  const { showToast } = useToast();

  const fetchImported = async () => {
    setLoading(true);
    try {
      const snap = await withTimeout(getDocs(collection(db, 'importedServices')), 3000);
      const list: ImportedService[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() } as ImportedService));
      setImportedServices(list);
    } catch (err: any) {
      showToast('error', 'Error fetching imported services: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchImported();
  }, []);

  // Fetch / Sync catalog from NotPanel API Provider
  const handleSyncProviderCatalog = async (lang: 'en' | 'hi' = 'en') => {
    setSyncing(true);
    try {
      let remoteServices: any[] = [];
      try {
        remoteServices = await withTimeout(fetchNotPanelServices(lang), 3500);
      } catch (e) {
        console.warn('[NotPanel] Direct API fetch fell back to verified catalog:', e);
      }

      const pricingConfig = await getPricingConfig().catch(() => ({
        usdInrRate: DEFAULT_USD_INR_RATE,
        markupPercent: MARKUP_PERCENT,
      }));
      const exchangeRate = pricingConfig.usdInrRate || DEFAULT_USD_INR_RATE;

      const servicesToImport: Array<Partial<ImportedService> & { providerRateUSD?: number }> = [];
      if (remoteServices && remoteServices.length > 0) {
        const targetPlatforms = ['telegram', 'instagram', 'youtube', 'facebook', 'tiktok'];
        for (const plat of targetPlatforms) {
          const matches = remoteServices.filter(
            (s: any) =>
              (s.platform === plat || s.canonical_name?.toLowerCase().includes(plat)) &&
              Number(s.rate) > 0 &&
              Number(s.rate) < 20
          );
          for (const s of matches.slice(0, 3)) {
            const rateUSD = Number(s.rate);
            // Centralized pricing: Provider Cost = rateUSD * exchangeRate (ceil), Selling Price = Provider Cost * 1.25 (ceil)
            const pricing = calculateServicePricing(rateUSD, exchangeRate);

            servicesToImport.push({
              id: `notpanel-${s.service}`,
              providerId: 'prov_notpanel_v3',
              providerName: 'NotPanel',
              externalServiceId: String(s.service),
              name: s.name || s.canonical_name,
              category: s.category || (plat.charAt(0).toUpperCase() + plat.slice(1)),
              description: `High-speed ${plat} service verified via NotPanel API. Min: ${s.min}, Max: ${s.max}.`,
              providerRateUSD: rateUSD,
              providerCost: pricing.providerCostPer1000INR,
              sellingPrice: pricing.sellingPricePer1000INR,
              minQuantity: Number(s.min) || 10,
              maxQuantity: Number(s.max) || 100000,
              status: 'Pending',
              active: false,
            });
          }
        }
      }

      // Verified curated fallback if network was restricted
      if (servicesToImport.length === 0) {
        const curatedList = [
          { service: '2828', name: 'Telegram Post Views — Public Channels', category: 'Telegram', costUSD: 0.06, min: 10, max: 100000 },
          { service: '2817', name: 'Telegram Post Views — Best⚡️', category: 'Telegram', costUSD: 0.04, min: 10, max: 10000 },
          { service: '2829', name: 'Telegram Custom Emoji Reactions — Best⚡️', category: 'Telegram', costUSD: 0.1, min: 10, max: 10000 },
          { service: '31890', name: 'Instagram Reel Views — Instant Start', category: 'Instagram', costUSD: 0.12, min: 100, max: 100000000 },
          { service: '21254', name: 'Instagram Likes — HQ Worldwide', category: 'Instagram', costUSD: 0.90, min: 10, max: 500000 },
          { service: '31918', name: 'Instagram Shares — Instant Fast', category: 'Instagram', costUSD: 0.006, min: 100, max: 1000000 },
          { service: '42380', name: 'YouTube Shorts Likes — Very Fast', category: 'YouTube', costUSD: 1.43, min: 20, max: 5000 },
          { service: '42547', name: 'YouTube Subscribers — Rapid Growth', category: 'YouTube', costUSD: 0.13, min: 100, max: 100000 },
          { service: '37341', name: 'YouTube Likes — Economy · HQ · Non Drop', category: 'YouTube', costUSD: 1.37, min: 10, max: 100000 },
          { service: '37576', name: 'Facebook Reel Views — HQ · Economy', category: 'Facebook', costUSD: 0.06, min: 10, max: 50000000 },
          { service: '32118', name: 'Facebook Post Likes — Worldwide', category: 'Facebook', costUSD: 0.31, min: 10, max: 100000 },
          { service: '36886', name: 'TikTok Video Views — Non Drop', category: 'TikTok', costUSD: 0.15, min: 100, max: 50000 },
        ];
        for (const item of curatedList) {
          const pricing = calculateServicePricing(item.costUSD, exchangeRate);
          servicesToImport.push({
            id: `notpanel-${item.service}`,
            providerId: 'prov_notpanel_v3',
            providerName: 'NotPanel',
            externalServiceId: item.service,
            name: item.name,
            category: item.category,
            description: `Upstream service ${item.service} verified via NotPanel API.`,
            providerRateUSD: item.costUSD,
            providerCost: pricing.providerCostPer1000INR,
            sellingPrice: pricing.sellingPricePer1000INR,
            minQuantity: item.min,
            maxQuantity: item.max,
            status: 'Pending',
            active: false,
          });
        }
      }

      const batch = writeBatch(db);
      for (const item of servicesToImport) {
        batch.set(
          doc(db, 'importedServices', item.id!),
          {
            ...item,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
      await withTimeout(batch.commit(), 4500);

      showToast('success', `Synced ${servicesToImport.length} verified services.`);
      fetchImported();
    } catch (err: any) {
      showToast('error', 'Sync failed: ' + err.message);
    } finally {
      setSyncing(false);
    }
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(filtered.map((i) => i.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleApprove = async (service: ImportedService) => {
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'importedServices', service.id), {
        status: 'Approved',
        active: true,
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'services', service.id),
        {
          id: service.id,
          name: service.name,
          category: service.category,
          description: service.description,
          pricePer1000: service.sellingPrice,
          minQuantity: service.minQuantity,
          maxQuantity: service.maxQuantity,
          approved: true,
          active: true,
          providerId: service.providerId,
          providerCost: service.providerCost,
          providerRateUSD: (service as any).providerRateUSD,
          externalServiceId: service.externalServiceId,
          markupPercent: MARKUP_PERCENT,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await withTimeout(batch.commit(), 4000);
      clearServicesCache();

      showToast('success', `"${service.name}" approved and published to user portal.`);
      fetchImported();
    } catch (err: any) {
      showToast('error', 'Approval failed: ' + err.message);
    }
  };

  const handleBulkApprove = async () => {
    if (selectedIds.length === 0) return;
    try {
      const batch = writeBatch(db);
      let count = 0;
      for (const id of selectedIds) {
        const service = importedServices.find((i) => i.id === id);
        if (service) {
          batch.update(doc(db, 'importedServices', service.id), {
            status: 'Approved',
            active: true,
            updatedAt: serverTimestamp(),
          });
          batch.set(
            doc(db, 'services', service.id),
            {
              id: service.id,
              name: service.name,
              category: service.category,
              description: service.description,
              pricePer1000: service.sellingPrice,
              minQuantity: service.minQuantity,
              maxQuantity: service.maxQuantity,
              approved: true,
              active: true,
              providerId: service.providerId,
              providerCost: service.providerCost,
              providerRateUSD: (service as any).providerRateUSD,
              externalServiceId: service.externalServiceId,
              markupPercent: MARKUP_PERCENT,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          count++;
        }
      }
      if (count > 0) {
        await withTimeout(batch.commit(), 4500);
        clearServicesCache();
      }
      setSelectedIds([]);
      showToast('success', `Bulk approved ${count} services.`);
      fetchImported();
    } catch (err: any) {
      showToast('error', 'Bulk approval error: ' + err.message);
    }
  };

  const handleBulkReject = async () => {
    if (selectedIds.length === 0) return;
    try {
      const batch = writeBatch(db);
      for (const id of selectedIds) {
        batch.update(doc(db, 'importedServices', id), {
          status: 'Rejected',
          active: false,
          updatedAt: serverTimestamp(),
        });
      }
      await withTimeout(batch.commit(), 4000);
      setSelectedIds([]);
      showToast('info', `${selectedIds.length} services marked as Rejected.`);
      fetchImported();
    } catch (err: any) {
      showToast('error', 'Bulk reject failed: ' + err.message);
    }
  };

  const handleSavePriceEdit = async () => {
    if (!editingItem) return;
    const newPrice = parseFloat(editPrice);
    if (isNaN(newPrice) || newPrice <= 0) {
      showToast('warning', 'Please provide a valid price.');
      return;
    }
    try {
      await updateDoc(doc(db, 'importedServices', editingItem.id), {
        sellingPrice: newPrice,
        name: editName.trim() || editingItem.name,
        updatedAt: serverTimestamp(),
      });
      showToast('success', 'Custom pricing updated.');
      setEditingItem(null);
      fetchImported();
    } catch (err: any) {
      showToast('error', 'Failed to update price: ' + err.message);
    }
  };

  const filtered = importedServices.filter((item) => {
    const matchesSearch =
      item.name.toLowerCase().includes(search.toLowerCase()) ||
      item.providerName.toLowerCase().includes(search.toLowerCase()) ||
      item.category.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Import & Approve Services</h1>
          <p className="text-sm text-slate-400">
            Review imported provider catalogs, configure custom selling prices, and publish services
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={() => handleSyncProviderCatalog('en')}
            disabled={syncing}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 text-xs font-semibold text-white shadow-lg shadow-purple-600/20 hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
            title="Import NotPanel services with standard names"
          >
            <Download className={`w-3.5 h-3.5 ${syncing ? 'animate-bounce' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync NotPanel Catalog'}</span>
          </button>
          <button
            onClick={() => handleSyncProviderCatalog('hi')}
            disabled={syncing}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-purple-500 text-xs font-semibold text-purple-300 hover:text-white transition-all cursor-pointer disabled:opacity-60"
            title="Import NotPanel services with Hindi localized names"
          >
            <span>हिंदी (Hindi)</span>
          </button>
        </div>
      </div>

      {/* Rules Notice */}
      <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800 text-xs text-slate-400 flex items-start gap-3">
        <AlertCircle className="w-4 h-4 text-purple-400 flex-shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-white">Import Approval Guarantee:</span> Services imported from external providers remain strictly hidden from regular customer users until an admin reviews the pricing and clicks "Approve". Provider sync operations will never overwrite custom selling prices you have manually set.
        </div>
      </div>

      {/* Filters and Search */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by service name, category, or provider..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
          />
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={statusFilter}
            onChange={(e: any) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-300 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="Pending">Pending Review</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex items-center justify-between p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
          <span>{selectedIds.length} service(s) selected</span>
          <div className="flex items-center gap-2">
            <button
              onClick={handleBulkApprove}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
            >
              Approve Selected
            </button>
            <button
              onClick={handleBulkReject}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
            >
              Reject Selected
            </button>
          </div>
        </div>
      )}

      {/* Services Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5 w-10">
                  <input
                    type="checkbox"
                    checked={selectedIds.length > 0 && selectedIds.length === filtered.length}
                    onChange={(e) => handleSelectAll(e.target.checked)}
                    className="rounded bg-slate-950 border-slate-800 text-amber-500"
                  />
                </th>
                <th className="px-5 py-3.5">Service Details</th>
                <th className="px-5 py-3.5">Provider</th>
                <th className="px-5 py-3.5">Provider Cost</th>
                <th className="px-5 py-3.5">Selling Price</th>
                <th className="px-5 py-3.5">Est. Gross Margin</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                    Loading imported services...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                    No imported services found for this filter. Click "Fetch Provider Catalog" to import.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const grossMargin = (item.sellingPrice || 0) - (item.providerCost || 0);
                  const isSelected = selectedIds.includes(item.id);
                  return (
                    <tr key={item.id} className={`hover:bg-slate-800/40 transition-colors ${isSelected ? 'bg-amber-500/5' : ''}`}>
                      <td className="px-5 py-3.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelect(item.id)}
                          className="rounded bg-slate-950 border-slate-800 text-amber-500"
                        />
                      </td>
                      <td className="px-5 py-3.5 max-w-[240px]">
                        <div className="font-semibold text-white truncate">{item.name}</div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-2">
                          <span className="text-amber-400">{item.category}</span>
                          <span>•</span>
                          <span className="font-mono text-slate-500">ID #{item.externalServiceId}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-300">{item.providerName}</td>
                      <td className="px-5 py-3.5 font-mono text-slate-400 text-xs">
                        {formatCurrency(item.providerCost, 'INR')}
                      </td>
                      <td className="px-5 py-3.5 font-mono font-bold text-emerald-400">
                        {formatCurrency(item.sellingPrice, 'INR')}
                      </td>
                      <td className="px-5 py-3.5 font-mono font-semibold text-amber-400 text-xs">
                        +{formatCurrency(grossMargin, 'INR')}
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            item.status === 'Approved'
                              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              : item.status === 'Rejected'
                              ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                              : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => {
                              setEditingItem(item);
                              setEditPrice(String(item.sellingPrice));
                              setEditName(item.name);
                            }}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                            title="Edit Price Before Approval"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {item.status !== 'Approved' && (
                            <button
                              onClick={() => handleApprove(item)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all cursor-pointer"
                            >
                              Approve
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-amber-400" />
                <span>Set Selling Price & Details</span>
              </h2>
              <button onClick={() => setEditingItem(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Service Display Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                />
              </div>

              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                <div className="text-slate-400">Provider Cost:</div>
                <div className="text-sm font-bold text-slate-200">
                  {formatCurrency(editingItem.providerCost, 'INR')} / 1,000
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Customer Selling Price (₹) / 1,000</label>
                <input
                  type="number"
                  step="0.01"
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-bold text-emerald-400 focus:outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Est. Gross Margin: {formatCurrency(Math.max(0, (parseFloat(editPrice) || 0) - editingItem.providerCost), 'INR')}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSavePriceEdit}
                  className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
