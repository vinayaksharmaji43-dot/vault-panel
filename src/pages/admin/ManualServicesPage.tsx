import React, { useEffect, useMemo, useState } from 'react';
import {
  Layers,
  Plus,
  Search,
  Filter,
  Edit2,
  Trash2,
  CheckCircle,
  XCircle,
  Save,
  X,
  ChevronLeft,
  ChevronRight,
  Star,
} from 'lucide-react';
import {
  doc,
  setDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { supabase } from '../../lib/supabase';
import { formatCurrency } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';
import { PlatformLogo } from '../../components/PlatformLogo';
import {
  clearServicesCache,
  fetchAllAdminServices,
  publishNotPanelServicesToDatabase,
  setServiceFeatured,
} from '../../lib/servicesManager';
import type { ServiceDoc } from '../../types/dashboard';

const DEFAULT_CATEGORIES = ['YouTube', 'Instagram', 'Telegram', 'Facebook', 'TikTok', 'Other Digital Services'];
const PAGE_SIZE = 50;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('Operation timed out')), ms)
    ),
  ]);
}

export const ManualServicesPage: React.FC = () => {
  const [services, setServices] = useState<ServiceDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<ServiceDoc | null>(null);

  // Form states
  const [formName, setFormName] = useState('');
  const [formCat, setFormCat] = useState('YouTube');
  const [formDesc, setFormDesc] = useState('');
  const [formPrice, setFormPrice] = useState('100');
  const [formMin, setFormMin] = useState('100');
  const [formMax, setFormMax] = useState('100000');
  const [formApproved, setFormApproved] = useState(true);
  const [formActive, setFormActive] = useState(true);
  const [formFeatured, setFormFeatured] = useState(false);
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [togglingFeaturedId, setTogglingFeaturedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { showToast } = useToast();

  const [publishing, setPublishing] = useState(false);

  const fetchServices = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const list = await fetchAllAdminServices({ forceRefresh });
      setServices(list);
    } catch (err: any) {
      showToast('error', 'Failed to load services: ' + (err?.message || 'Error'));
    } finally {
      setLoading(false);
    }
  };

  const handlePublishNotPanel = async () => {
    setPublishing(true);
    try {
      const res = await publishNotPanelServicesToDatabase();
      if (res.success) {
        showToast('success', `Published ${res.count.toLocaleString()} verified services to user portal!`);
        await fetchServices(true);
      } else {
        showToast('error', res.error || 'Failed to publish services');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Publishing failed');
    } finally {
      setPublishing(false);
    }
  };

  useEffect(() => {
    fetchServices();
  }, []);

  const openCreateModal = () => {
    setEditingService(null);
    setFormName('');
    setFormCat('YouTube');
    setFormDesc('');
    setFormPrice('100');
    setFormMin('100');
    setFormMax('100000');
    setFormApproved(true);
    setFormActive(true);
    setFormFeatured(false);
    setModalOpen(true);
  };

  const openEditModal = (s: ServiceDoc) => {
    setEditingService(s);
    setFormName(s.name);
    setFormCat(s.category);
    setFormDesc(s.description || '');
    setFormPrice(String(s.pricePer1000));
    setFormMin(String(s.minQuantity));
    setFormMax(String(s.maxQuantity));
    setFormApproved(s.approved);
    setFormActive(s.active);
    setFormFeatured(Boolean(s.featured));
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      showToast('warning', 'Please provide a service name.');
      return;
    }

    const price = parseFloat(formPrice);
    const min = parseInt(formMin);
    const max = parseInt(formMax);

    if (isNaN(price) || price <= 0) {
      showToast('warning', 'Price must be a valid positive number.');
      return;
    }
    if (isNaN(min) || isNaN(max) || min <= 0 || max < min) {
      showToast('warning', 'Please check minimum and maximum quantities.');
      return;
    }

    setSaving(true);
    try {
      const serviceId = editingService ? editingService.id : `srv-${Date.now()}`;
      const nowIso = new Date().toISOString();
      const computedProviderCost =
        editingService?.providerCost && editingService.providerCost > 0
          ? editingService.providerCost
          : Math.round((price / 1.25) * 100) / 100;

      const savedService: ServiceDoc = {
        ...(editingService || {}),
        id: serviceId,
        name: formName.trim(),
        category: formCat,
        description: formDesc.trim(),
        pricePer1000: price,
        providerCost: computedProviderCost,
        minQuantity: min,
        maxQuantity: max,
        approved: formApproved,
        active: formActive,
        markupPercent: 25,
      };

      const firestorePayload: Partial<ServiceDoc> & { updatedAt?: any; createdAt?: any } = {
        id: serviceId,
        name: savedService.name,
        category: savedService.category,
        description: savedService.description,
        pricePer1000: savedService.pricePer1000,
        providerCost: savedService.providerCost,
        minQuantity: savedService.minQuantity,
        maxQuantity: savedService.maxQuantity,
        approved: savedService.approved,
        active: savedService.active,
        markupPercent: 25,
        updatedAt: serverTimestamp(),
      };
      if (!editingService) {
        firestorePayload.createdAt = serverTimestamp();
      }

      const firestoreSave = withTimeout(
        setDoc(doc(db, 'services', serviceId), firestorePayload, { merge: true }).then(() => 'firestore'),
        4000
      );

      const supabaseSave = withTimeout(
        Promise.resolve(
          supabase.from('services').upsert(
            {
              id: serviceId,
              name: savedService.name,
              category: savedService.category,
              description: savedService.description,
              price_per_1000: savedService.pricePer1000,
              min_quantity: savedService.minQuantity,
              max_quantity: savedService.maxQuantity,
              approved: savedService.approved,
              active: savedService.active,
              updated_at: nowIso,
              ...(editingService ? {} : { created_at: nowIso }),
            },
            { onConflict: 'id' }
          )
        ).then(({ error }) => {
          if (error) throw new Error(error.message);
          return 'supabase';
        }),
        4000
      );

      // Keep both databases in sync without blocking UI on whichever is slower
      await Promise.any([firestoreSave, supabaseSave]);

      await setServiceFeatured(serviceId, formFeatured).catch(() => undefined);
      savedService.featured = formFeatured;

      clearServicesCache();
      setServices((prev) => {
        if (editingService) {
          return prev.map((s) => (s.id === serviceId ? savedService : s));
        }
        return [savedService, ...prev];
      });

      showToast('success', editingService ? 'Service updated successfully.' : 'New service created.');
      setModalOpen(false);
    } catch (err: any) {
      const detail = err?.errors?.[0]?.message || err?.message || 'Network timeout';
      showToast('error', 'Failed to save service: ' + detail);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete service "${name}"? This action cannot be undone.`)) {
      return;
    }
    try {
      const firestoreDel = withTimeout(deleteDoc(doc(db, 'services', id)), 3500);
      const supabaseDel = withTimeout(
        Promise.resolve(supabase.from('services').delete().eq('id', id)).then(({ error }) => {
          if (error) throw new Error(error.message);
        }),
        3500
      );
      await Promise.any([firestoreDel, supabaseDel]);
      clearServicesCache();
      showToast('success', 'Service deleted.');
      setServices((prev) => prev.filter((s) => s.id !== id));
    } catch (err: any) {
      showToast('error', 'Delete failed: ' + (err?.message || 'Network error'));
    }
  };

  const dynamicCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of DEFAULT_CATEGORIES) counts.set(c, 0);
    for (const s of services) {
      counts.set(s.category, (counts.get(s.category) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [services]);

  const handleToggleFeatured = async (s: ServiceDoc) => {
    const nextFeatured = !s.featured;
    setTogglingFeaturedId(s.id);
    try {
      await setServiceFeatured(s.id, nextFeatured);
      setServices((prev) =>
        prev.map((item) => (item.id === s.id ? { ...item, featured: nextFeatured } : item))
      );
      showToast(
        'success',
        nextFeatured ? `"${s.name}" marked as Featured.` : `"${s.name}" removed from Featured.`
      );
    } catch (err: any) {
      showToast('error', 'Failed to update featured status: ' + (err?.message || 'Error'));
    } finally {
      setTogglingFeaturedId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      if (featuredOnly && !s.featured) return false;
      if (selectedCat !== 'All' && s.category !== selectedCat) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q) ||
        (s.externalServiceId || '').toLowerCase().includes(q)
      );
    });
  }, [services, search, selectedCat]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedServices = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Manual Services</h1>
          <p className="text-sm text-slate-400">Add, configure, and price services offered on the customer portal</p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={handlePublishNotPanel}
            disabled={publishing}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-amber-500/50 text-xs font-semibold text-amber-300 hover:text-white transition-all cursor-pointer disabled:opacity-60"
            title="Publish all verified NotPanel services directly to user portal"
          >
            <span>{publishing ? 'Publishing...' : 'Sync NotPanel Services'}</span>
          </button>
          <button
            onClick={openCreateModal}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-xs font-semibold text-white shadow-lg shadow-amber-600/20 hover:brightness-110 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Service</span>
          </button>
        </div>
      </div>

      {/* Filter and search */}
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
            placeholder="Search services by title, platform, ID, or description..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
          />
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={selectedCat}
            onChange={(e) => {
              setSelectedCat(e.target.value);
              setCurrentPage(1);
            }}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-300 focus:outline-none"
          >
            <option value="All">All Platforms ({services.length.toLocaleString()})</option>
            {dynamicCategories.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name} ({c.count.toLocaleString()})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setFeaturedOnly((v) => !v);
              setCurrentPage(1);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              featuredOnly
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${featuredOnly ? 'fill-amber-400 text-amber-400' : ''}`} />
            <span>Featured</span>
          </button>
        </div>
      </div>

      {/* Services Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5">Service Name</th>
                <th className="px-5 py-3.5">Category</th>
                <th className="px-5 py-3.5">Selling Price / 1K</th>
                <th className="px-5 py-3.5">Min / Max Qty</th>
                <th className="px-5 py-3.5">Approved</th>
                <th className="px-5 py-3.5">Active</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    Loading services...
                  </td>
                </tr>
              ) : paginatedServices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    No services found. Click "Add New Service" to create one.
                  </td>
                </tr>
              ) : (
                paginatedServices.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="px-5 py-3.5 font-medium text-white max-w-[260px]">
                      <div className="flex items-center gap-2.5">
                        <PlatformLogo platform={s.category} size="xs" />
                        <div className="min-w-0">
                          <div className="truncate font-semibold">{s.name}</div>
                          <div className="text-[11px] text-slate-400 truncate">{s.description || 'No description'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="text-xs px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">
                        {s.category}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-bold text-amber-400">
                      {formatCurrency(s.pricePer1000, 'INR')}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-300 font-mono">
                      {s.minQuantity.toLocaleString()} – {s.maxQuantity.toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5">
                      {s.approved ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400 text-xs">
                          <CheckCircle className="w-3.5 h-3.5" /> Approved
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-400 text-xs">
                          <XCircle className="w-3.5 h-3.5" /> Pending
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      {s.active ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400">
                          Active
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-400">
                          Disabled
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleFeatured(s)}
                          disabled={togglingFeaturedId === s.id}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            s.featured
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                              : 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-amber-300'
                          }`}
                          title={s.featured ? 'Remove from Featured' : 'Mark as Featured'}
                        >
                          <Star className={`w-3.5 h-3.5 ${s.featured ? 'fill-amber-400 text-amber-400' : ''}`} />
                        </button>
                        <button
                          onClick={() => openEditModal(s)}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 transition-colors cursor-pointer"
                          title="Edit"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(s.id, s.name)}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-rose-400 transition-colors cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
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

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Layers className="w-5 h-5 text-amber-400" />
                <span>{editingService ? 'Edit Service' : 'Add New Service'}</span>
              </h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Service Title *</label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g., YouTube High-Retention Organic Views"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-amber-500/50"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Category *</label>
                <select
                  value={formCat}
                  onChange={(e) => setFormCat(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                >
                  {!dynamicCategories.some((c) => c.name === formCat) && formCat && (
                    <option value={formCat}>{formCat}</option>
                  )}
                  {dynamicCategories.map((c) => (
                    <option key={c.name} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Description & Instructions</label>
                <textarea
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Instructions for the user when placing orders..."
                  rows={3}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-amber-500/50"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Selling Price / 1K (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Min Quantity *</label>
                  <input
                    type="number"
                    required
                    value={formMin}
                    onChange={(e) => setFormMin(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Max Quantity *</label>
                  <input
                    type="number"
                    required
                    value={formMax}
                    onChange={(e) => setFormMax(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formApproved}
                    onChange={(e) => setFormApproved(e.target.checked)}
                    className="rounded bg-slate-950 border-slate-800 text-amber-500 focus:ring-0"
                  />
                  <span className="text-slate-300 font-medium">Approved by Admin</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formActive}
                    onChange={(e) => setFormActive(e.target.checked)}
                    className="rounded bg-slate-950 border-slate-800 text-amber-500 focus:ring-0"
                  />
                  <span className="text-slate-300 font-medium">Active (Visible to users)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formFeatured}
                    onChange={(e) => setFormFeatured(e.target.checked)}
                    className="rounded bg-slate-950 border-slate-800 text-amber-500 focus:ring-0"
                  />
                  <span className="text-amber-300 font-medium">Featured on Overview</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-white font-semibold hover:brightness-110 transition-all cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save Service'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
