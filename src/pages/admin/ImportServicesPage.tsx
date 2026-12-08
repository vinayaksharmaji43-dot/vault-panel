import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Filter,
  X,
  Edit2,
  Download,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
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
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';
import { PlatformLogo } from '../../components/PlatformLogo';
import { fetchNotPanelServices } from '../../lib/notpanelApi';
import {
  buildServiceDescription,
  detectPlatformSlugFromText,
  formatPlatformName,
} from '../../lib/platformUtils';
import {
  clearServicesCache,
  fetchAdminSyncDiagnostics,
  fetchAllAdminServices,
  triggerServerCatalogSync,
} from '../../lib/servicesManager';
import {
  calculateServicePricing,
  calculateServicePricingFromINR,
  getPricingConfig,
  getServerMarkupConfig,
  getServiceServerKey,
  DEFAULT_USD_INR_RATE,
  MARKUP_PERCENT,
  SERVER2_MARKUP_PERCENT,
  SERVER3_MARKUP_PERCENT,
} from '../../lib/pricing';
import type { ImportedService, NotPanelSyncDiagnostics } from '../../types/admin';

const PAGE_SIZE = 50;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('Operation timed out')), ms)
    ),
  ]);
}

export const ImportServicesPage: React.FC = () => {
  const { user } = useAuth();
  const [importedServices, setImportedServices] = useState<ImportedService[]>([]);
  const [diagnostics, setDiagnostics] = useState<NotPanelSyncDiagnostics | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Pending' | 'Approved' | 'Rejected'>('all');
  const [platformFilter, setPlatformFilter] = useState('All');
  const [providerFilter, setProviderFilter] = useState<'Server 1' | 'Server 2' | 'Server 3'>('Server 1');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  // Edit price before approval modal
  const [editingItem, setEditingItem] = useState<ImportedService | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [editName, setEditName] = useState('');

  const { showToast } = useToast();

  const fetchImported = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const [allDbServices, diag, fsSnap] = await Promise.all([
        fetchAllAdminServices({ forceRefresh }),
        fetchAdminSyncDiagnostics().catch(() => null),
        withTimeout(getDocs(collection(db, 'importedServices')), 2500).catch(() => null),
      ]);

      if (diag) setDiagnostics(diag);

      const merged = new Map<string, ImportedService>();

      for (const s of allDbServices) {
        const srvKey = getServiceServerKey(s.id, s.providerId);
        const isSmmVault = srvKey === 'server3';
        const isPrimeSmm = srvKey === 'server2';
        const isNotPanel =
          srvKey === 'server1' &&
          (s.id.startsWith('notpanel-') ||
            s.id.startsWith('np_') ||
            s.providerId === 'prov_notpanel_v3');
        const { multiplier: fallbackDiv } = getServerMarkupConfig(srvKey);
        const pCost = s.providerCost || Math.round((s.pricePer1000 / fallbackDiv) * 100) / 100;
        merged.set(s.id, {
          id: s.id,
          providerId:
            s.providerId ||
            (isSmmVault
              ? 'prov_smmvault_v2'
              : isPrimeSmm
              ? 'prov_primesmm_v2'
              : 'prov_notpanel_v3'),
          providerName: isSmmVault
            ? 'Server 3'
            : isPrimeSmm
            ? 'Server 2'
            : isNotPanel
            ? 'Server 1'
            : 'Manual',
          externalServiceId:
            s.externalServiceId || s.id.replace(/^(notpanel-|primesmm-|smmvault-|np_)/, ''),
          name: s.name,
          category: s.category,
          description: s.description || '',
          providerCost: pCost,
          sellingPrice: s.pricePer1000,
          minQuantity: s.minQuantity,
          maxQuantity: s.maxQuantity,
          status: s.approved ? 'Approved' : 'Pending',
          active: s.active,
        });
      }

      fsSnap?.forEach((d) => {
        const item = { id: d.id, ...d.data() } as ImportedService;
        if (!merged.has(item.id) || item.status === 'Pending') {
          merged.set(item.id, item);
        }
      });

      setImportedServices(Array.from(merged.values()));
    } catch (err: any) {
      showToast('error', 'Error fetching imported services: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchImported(false);
  }, []);

  // Fetch / Sync ALL services from upstream API Providers via server-side proxy
  const handleSyncProviderCatalog = async (
    lang: 'en' | 'hi' = 'en',
    provider: 'all' | 'notpanel' | 'primesmm' | 'smmvault' = 'all'
  ) => {
    setSyncing(true);
    try {
      // 1. For default English sync, prefer full server-side catalog sync
      if (lang === 'en') {
        const idToken = user ? await user.getIdToken().catch(() => undefined) : undefined;
        const serverSync = await triggerServerCatalogSync(idToken, provider);
        if (serverSync.serverSupported && serverSync.success) {
          showToast(
            'success',
            serverSync.message || 'Full provider catalog synchronized across all platforms.'
          );
          await fetchImported(true);
          return;
        }
      }

      const targetProviders: Array<'notpanel' | 'primesmm' | 'smmvault'> =
        provider === 'all' ? ['notpanel', 'primesmm', 'smmvault'] : [provider];

      const pricingConfig = await getPricingConfig().catch(() => ({
        usdInrRate: DEFAULT_USD_INR_RATE,
        markupPercent: MARKUP_PERCENT,
      }));
      const exchangeRate = pricingConfig.usdInrRate || DEFAULT_USD_INR_RATE;
      const nowIso = new Date().toISOString();

      let totalSynced = 0;
      for (const provKey of targetProviders) {
        const remoteServices = await withTimeout(
          fetchNotPanelServices(lang, provKey),
          20000
        ).catch(() => []);
        if (!Array.isArray(remoteServices) || remoteServices.length === 0) continue;

        const isSmmVault = provKey === 'smmvault';
        const isPrimeSmm = provKey === 'primesmm';
        const rowsToUpsert: Array<Record<string, any>> = [];
        for (const s of remoteServices) {
          const rawRate = Number(s.rate);
          if (!s.service || !Number.isFinite(rawRate) || rawRate < 0) continue;

          const slug =
            (s.platform || '').trim().toLowerCase() ||
            detectPlatformSlugFromText(s.category, s.name);
          const platformDisplay = formatPlatformName(slug, s.category);
          const pricing = isSmmVault
            ? calculateServicePricingFromINR(rawRate, SERVER3_MARKUP_PERCENT)
            : isPrimeSmm
            ? calculateServicePricingFromINR(rawRate, SERVER2_MARKUP_PERCENT)
            : calculateServicePricing(rawRate, exchangeRate);
          const rawMin = parseInt(String(s.min ?? '1').replace(/[^\d]/g, ''), 10);
          const rawMax = parseInt(String(s.max ?? '100000').replace(/[^\d]/g, ''), 10);
          const minQty = Number.isFinite(rawMin) && rawMin >= 1 ? rawMin : 1;
          const maxQty =
            Number.isFinite(rawMax) && rawMax >= minQty
              ? Math.min(2147483647, rawMax)
              : Math.max(minQty, 100000);

          rowsToUpsert.push({
            id: `${provKey}-${s.service}`,
            name: s.name || s.canonical_name || `Service #${s.service}`,
            category: platformDisplay,
            description: buildServiceDescription(s as any),
            price_per_1000: pricing.sellingPricePer1000INR,
            min_quantity: minQty,
            max_quantity: maxQty,
            approved: true,
            active: true,
            updated_at: nowIso,
          });
        }

        for (let i = 0; i < rowsToUpsert.length; i += 500) {
          const chunk = rowsToUpsert.slice(i, i + 500);
          const { error } = await supabase.from('services').upsert(chunk, { onConflict: 'id' });
          if (error) throw new Error(error.message);
        }
        totalSynced += rowsToUpsert.length;
      }

      if (totalSynced === 0) {
        throw new Error('No services returned from provider API proxy.');
      }

      clearServicesCache();
      showToast(
        'success',
        `Synchronized ${totalSynced.toLocaleString()} services (${lang.toUpperCase()}).`
      );
      await fetchImported(true);
    } catch (err: any) {
      showToast('error', err?.message || 'Sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const serverScopedServices = useMemo(
    () => importedServices.filter((item) => item.providerName === providerFilter),
    [importedServices, providerFilter]
  );

  const platformOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of serverScopedServices) {
      counts.set(item.category, (counts.get(item.category) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [serverScopedServices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return serverScopedServices.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (platformFilter !== 'All' && item.category !== platformFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.providerName.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.externalServiceId || '').toLowerCase().includes(q)
      );
    });
  }, [serverScopedServices, search, statusFilter, platformFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(paginatedItems.map((i) => i.id));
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
      const nowIso = new Date().toISOString();
      const sbSave = withTimeout(
        Promise.resolve(
          supabase.from('services').upsert(
            {
              id: service.id,
              name: service.name,
              category: service.category,
              description: service.description || '',
              price_per_1000: service.sellingPrice,
              min_quantity: service.minQuantity,
              max_quantity: service.maxQuantity,
              approved: true,
              active: true,
              updated_at: nowIso,
            },
            { onConflict: 'id' }
          )
        ).then(({ error }) => {
          if (error) throw new Error(error.message);
        }),
        4000
      );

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
          externalServiceId: service.externalServiceId,
          markupPercent: MARKUP_PERCENT,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      const fsSave = withTimeout(batch.commit(), 4000);

      await Promise.any([sbSave, fsSave]);
      clearServicesCache();
      setImportedServices((prev) =>
        prev.map((i) => (i.id === service.id ? { ...i, status: 'Approved', active: true } : i))
      );
      showToast('success', `"${service.name}" approved and published to user portal.`);
    } catch (err: any) {
      showToast('error', 'Approval failed: ' + err.message);
    }
  };

  const handleBulkApprove = async () => {
    if (selectedIds.length === 0) return;
    try {
      const nowIso = new Date().toISOString();
      const selectedItems = importedServices.filter((i) => selectedIds.includes(i.id));
      const sbSave = withTimeout(
        Promise.resolve(
          supabase.from('services').upsert(
            selectedItems.map((s) => ({
              id: s.id,
              name: s.name,
              category: s.category,
              description: s.description || '',
              price_per_1000: s.sellingPrice,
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
        4500
      );

      await sbSave;
      clearServicesCache();
      setImportedServices((prev) =>
        prev.map((i) => (selectedIds.includes(i.id) ? { ...i, status: 'Approved', active: true } : i))
      );
      setSelectedIds([]);
      showToast('success', `Bulk approved ${selectedItems.length} services.`);
    } catch (err: any) {
      showToast('error', 'Bulk approval error: ' + err.message);
    }
  };

  const handleBulkReject = async () => {
    if (selectedIds.length === 0) return;
    try {
      const { error } = await supabase
        .from('services')
        .update({ approved: false, active: false, updated_at: new Date().toISOString() })
        .in('id', selectedIds);
      if (error) throw new Error(error.message);

      clearServicesCache();
      setImportedServices((prev) =>
        prev.map((i) => (selectedIds.includes(i.id) ? { ...i, status: 'Rejected', active: false } : i))
      );
      setSelectedIds([]);
      showToast('info', `${selectedIds.length} services marked as Rejected.`);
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
      const newName = editName.trim() || editingItem.name;
      const sbUpdate = withTimeout(
        Promise.resolve(
          supabase
            .from('services')
            .update({
              price_per_1000: newPrice,
              name: newName,
              updated_at: new Date().toISOString(),
            })
            .eq('id', editingItem.id)
        ).then(({ error }) => {
          if (error) throw new Error(error.message);
        }),
        3500
      );

      const fsUpdate = withTimeout(
        updateDoc(doc(db, 'importedServices', editingItem.id), {
          sellingPrice: newPrice,
          name: newName,
          updatedAt: serverTimestamp(),
        }),
        3500
      );

      await Promise.any([sbUpdate, fsUpdate]);
      clearServicesCache();
      setImportedServices((prev) =>
        prev.map((i) =>
          i.id === editingItem.id ? { ...i, sellingPrice: newPrice, name: newName } : i
        )
      );
      showToast('success', 'Custom pricing updated.');
      setEditingItem(null);
    } catch (err: any) {
      showToast('error', 'Failed to update price: ' + err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Import & Approve Services</h1>
          <p className="text-sm text-slate-400">
            {providerFilter}: {serverScopedServices.length.toLocaleString()} synced services across{' '}
            {platformOptions.length} platforms
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            onClick={() => handleSyncProviderCatalog('en', 'notpanel')}
            disabled={syncing}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 text-xs font-semibold text-white shadow-lg shadow-purple-600/20 hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
            title="Sync Server 1 catalog via server API"
          >
            <Download className={`w-3.5 h-3.5 ${syncing ? 'animate-bounce' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync Server 1'}</span>
          </button>
          <button
            onClick={() => handleSyncProviderCatalog('en', 'primesmm')}
            disabled={syncing}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 text-xs font-semibold text-white shadow-lg shadow-emerald-600/20 hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
            title="Sync Server 2 catalog (https://primesmm.org/api/v2)"
          >
            <Download className={`w-3.5 h-3.5 ${syncing ? 'animate-bounce' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync Server 2'}</span>
          </button>
          <button
            onClick={() => handleSyncProviderCatalog('en', 'smmvault')}
            disabled={syncing}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-amber-500 text-xs font-semibold text-white shadow-lg shadow-fuchsia-600/20 hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
            title="Sync Server 3 catalog (https://smmvault.in/api/v2)"
          >
            <Download className={`w-3.5 h-3.5 ${syncing ? 'animate-bounce' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync Server 3'}</span>
          </button>
          <button
            onClick={() => handleSyncProviderCatalog('hi', 'notpanel')}
            disabled={syncing}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-purple-500 text-xs font-semibold text-purple-300 hover:text-white transition-all cursor-pointer disabled:opacity-60"
            title="Sync localized Hindi service names for Server 1"
          >
            <span>हिंदी (Server 1)</span>
          </button>
        </div>
      </div>

      {/* Diagnostics Summary Bar */}
      {diagnostics && (
        <div className="p-4 rounded-xl bg-slate-900/70 border border-cyan-500/25 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-slate-300">
              Provider: <strong className="text-white font-mono">{diagnostics.totalFromProvider.toLocaleString()}</strong>
            </span>
            <span className="text-slate-300">
              Saved in DB: <strong className="text-cyan-400 font-mono">{diagnostics.totalSavedInDb.toLocaleString()}</strong>
            </span>
            <span className="text-slate-300">
              Displayed: <strong className="text-emerald-400 font-mono">{diagnostics.totalDisplayedOnWebsite.toLocaleString()}</strong>
            </span>
            <span className="text-slate-300">
              Platforms: <strong className="text-indigo-400 font-mono">{diagnostics.totalPlatformsDetected}</strong>
            </span>
            <span className="text-slate-300">
              Missing: <strong className="text-emerald-400 font-mono">{diagnostics.missingServicesCount}</strong>
            </span>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/25">
            {diagnostics.syncStatus === 'healthy' ? 'Sync Healthy' : diagnostics.syncStatus}
          </span>
        </div>
      )}

      {/* Rules Notice */}
      <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800 text-xs text-slate-400 flex items-start gap-3">
        <AlertCircle className="w-4 h-4 text-purple-400 flex-shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-white">Full Catalog Sync:</span> All platforms and services returned by the provider API are preserved with their original service IDs and existing descriptions, and priced using +25% markup (Server 1), +30% commission (Server 2), and +45% commission (Server 3).
        </div>
      </div>

      {/* Filters and Search */}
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
            placeholder="Search by service name, platform, or service ID..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
          />
        </div>
        <div className="inline-flex items-center rounded-xl bg-slate-900 border border-slate-800 p-1 flex-shrink-0">
          <button
            type="button"
            onClick={() => {
              setProviderFilter('Server 1');
              setPlatformFilter('All');
              setCurrentPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              providerFilter === 'Server 1'
                ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Server 1 ({importedServices.filter((i) => i.providerName === 'Server 1').length.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => {
              setProviderFilter('Server 2');
              setPlatformFilter('All');
              setCurrentPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              providerFilter === 'Server 2'
                ? 'bg-gradient-to-r from-emerald-600 to-cyan-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Server 2 ({importedServices.filter((i) => i.providerName === 'Server 2').length.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => {
              setProviderFilter('Server 3');
              setPlatformFilter('All');
              setCurrentPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              providerFilter === 'Server 3'
                ? 'bg-gradient-to-r from-fuchsia-600 to-amber-500 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Server 3 ({importedServices.filter((i) => i.providerName === 'Server 3').length.toLocaleString()})
          </button>
        </div>
        <select
          value={platformFilter}
          onChange={(e) => {
            setPlatformFilter(e.target.value);
            setCurrentPage(1);
          }}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-300 focus:outline-none w-full sm:w-56"
        >
          <option value="All">All Platforms ({serverScopedServices.length.toLocaleString()})</option>
          {platformOptions.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name} ({p.count.toLocaleString()})
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={statusFilter}
            onChange={(e: any) => {
              setStatusFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-300 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="Approved">Approved</option>
            <option value="Pending">Pending Review</option>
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
                    checked={
                      paginatedItems.length > 0 &&
                      paginatedItems.every((i) => selectedIds.includes(i.id))
                    }
                    onChange={(e) => handleSelectAll(e.target.checked)}
                    className="rounded bg-slate-950 border-slate-800 text-amber-500"
                  />
                </th>
                <th className="px-5 py-3.5">Service Details</th>
                <th className="px-5 py-3.5">Provider</th>
                <th className="px-5 py-3.5">Provider Cost</th>
                <th className="px-5 py-3.5">Selling Price</th>
                <th className="px-5 py-3.5">Est. Profit</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                    Loading services...
                  </td>
                </tr>
              ) : paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                    No services matched your filter.
                  </td>
                </tr>
              ) : (
                paginatedItems.map((item) => {
                  const grossMargin = (item.sellingPrice || 0) - (item.providerCost || 0);
                  const isSelected = selectedIds.includes(item.id);
                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-slate-800/40 transition-colors ${
                        isSelected ? 'bg-amber-500/5' : ''
                      }`}
                    >
                      <td className="px-5 py-3.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelect(item.id)}
                          className="rounded bg-slate-950 border-slate-800 text-amber-500"
                        />
                      </td>
                      <td className="px-5 py-3.5 max-w-[280px]">
                        <div className="flex items-center gap-2.5">
                          <PlatformLogo platform={item.category} size="xs" />
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">{item.name}</div>
                            <div className="text-[11px] text-slate-400 flex items-center gap-2">
                              <span className="text-amber-400">{item.category}</span>
                              <span>•</span>
                              <span className="font-mono text-slate-500">ID #{item.externalServiceId}</span>
                            </div>
                          </div>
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
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                            title="Edit Price"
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

        {/* Pagination */}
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
                  Est. Profit: {formatCurrency(Math.max(0, (parseFloat(editPrice) || 0) - editingItem.providerCost), 'INR')}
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
