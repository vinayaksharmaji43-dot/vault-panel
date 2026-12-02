import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  Star,
  Upload,
  Save,
  X,
  Tag,
  Sparkles,
  Settings,
  Layers,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useToast } from '../../components/admin/ToastProvider';
import {
  fetchAdminSubscriptionCatalog,
  removeAdminSubscriptionPlan,
  removeAdminSubscriptionService,
  saveAdminSubscriptionContactSettings,
  saveAdminSubscriptionPlan,
  saveAdminSubscriptionService,
  uploadSubscriptionServiceLogo,
} from '../../lib/subscriptionsApi';
import {
  calculateDiscountPercent,
  formatDiscountLabel,
  formatSubscriptionPrice,
  getAvailabilityMeta,
  slugifyServiceName,
} from '../../lib/subscriptionPricing';
import type {
  PlanAvailability,
  SubscriptionAvailability,
  SubscriptionCategory,
  SubscriptionContactSettings,
  SubscriptionPlan,
  SubscriptionService,
} from '../../types/subscriptions';

export const AdminSubscriptionsPage: React.FC = () => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<'catalog' | 'settings'>('catalog');

  const [categories, setCategories] = useState<SubscriptionCategory[]>([]);
  const [services, setServices] = useState<SubscriptionService[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');

  // Service modal state
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<SubscriptionService | null>(null);
  const [svcName, setSvcName] = useState('');
  const [svcSlug, setSvcSlug] = useState('');
  const [svcCategoryId, setSvcCategoryId] = useState('');
  const [svcDescription, setSvcDescription] = useState('');
  const [svcLogoUrl, setSvcLogoUrl] = useState('');
  const [svcTerms, setSvcTerms] = useState('');
  const [svcAvailability, setSvcAvailability] = useState<SubscriptionAvailability>('available');
  const [svcFeatured, setSvcFeatured] = useState(false);
  const [svcActive, setSvcActive] = useState(true);
  const [svcOrder, setSvcOrder] = useState('0');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [savingService, setSavingService] = useState(false);

  // Plan modal state
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [planService, setPlanService] = useState<SubscriptionService | null>(null);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [planName, setPlanName] = useState('');
  const [planDuration, setPlanDuration] = useState('1 Month');
  const [planDurationDays, setPlanDurationDays] = useState('30');
  const [planRefPrice, setPlanRefPrice] = useState('499');
  const [planOtherPrice, setPlanOtherPrice] = useState('');
  const [planSellPrice, setPlanSellPrice] = useState('299');
  const [planCurrency, setPlanCurrency] = useState('INR');
  const [planAvailability, setPlanAvailability] = useState<PlanAvailability>('available');
  const [planActive, setPlanActive] = useState(true);
  const [planFeaturesText, setPlanFeaturesText] = useState('');
  const [planOrder, setPlanOrder] = useState('0');
  const [savingPlan, setSavingPlan] = useState(false);

  // Official Contact & Retention Settings
  const [contactSettings, setContactSettings] = useState<SubscriptionContactSettings>({
    whatsapp_enabled: false,
    whatsapp_url: '',
    whatsapp_label: 'Official WhatsApp',
    telegram_enabled: false,
    telegram_url: '',
    telegram_label: 'Official Telegram',
    instagram_enabled: false,
    instagram_url: '',
    instagram_label: 'Official Instagram',
    chat_retention_days: null,
    primary_channel_notice:
      'Vault Panel Private Order Chat is our primary, secure communication channel for all subscription orders.',
  });
  const [retentionInput, setRetentionInput] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminSubscriptionCatalog();
      setCategories(data.categories);
      setServices(data.services);
      setContactSettings(data.contactSettings);
      setRetentionInput(
        data.contactSettings.chat_retention_days !== null &&
          data.contactSettings.chat_retention_days !== undefined
          ? String(data.contactSettings.chat_retention_days)
          : ''
      );
      if (!svcCategoryId && data.categories[0]) {
        setSvcCategoryId(data.categories[0].id);
      }
    } catch (err: unknown) {
      showToast('error', (err as Error)?.message || 'Failed to load subscription catalog.');
    } finally {
      setLoading(false);
    }
  }, [showToast, svcCategoryId]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return services.filter((s) => {
      const matchCat = categoryFilter === 'All' || s.category_id === categoryFilter;
      const matchSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [services, categoryFilter, searchQuery]);

  const liveDiscountPreview = useMemo(
    () => calculateDiscountPercent(Number(planRefPrice), Number(planSellPrice)),
    [planRefPrice, planSellPrice]
  );

  const openCreateService = () => {
    setEditingService(null);
    setSvcName('');
    setSvcSlug('');
    setSvcCategoryId(categories[0]?.id || '');
    setSvcDescription('');
    setSvcLogoUrl('');
    setSvcTerms('');
    setSvcAvailability('available');
    setSvcFeatured(false);
    setSvcActive(true);
    setSvcOrder(String(services.length + 1));
    setServiceModalOpen(true);
  };

  const openEditService = (svc: SubscriptionService) => {
    setEditingService(svc);
    setSvcName(svc.name);
    setSvcSlug(svc.slug);
    setSvcCategoryId(svc.category_id);
    setSvcDescription(svc.description || '');
    setSvcLogoUrl(svc.logo_url || '');
    setSvcTerms(svc.terms_and_conditions || '');
    setSvcAvailability(svc.availability_status);
    setSvcFeatured(svc.is_featured);
    setSvcActive(svc.is_active);
    setSvcOrder(String(svc.display_order ?? 0));
    setServiceModalOpen(true);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('warning', 'Logo file must be under 5 MB.');
      return;
    }
    setUploadingLogo(true);
    try {
      const res = await uploadSubscriptionServiceLogo(file);
      setSvcLogoUrl(res.url);
      showToast('success', 'Service logo uploaded.');
    } catch (err: unknown) {
      showToast('error', (err as Error)?.message || 'Logo upload failed.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!svcName.trim()) {
      showToast('warning', 'Service name is required.');
      return;
    }
    if (!svcCategoryId) {
      showToast('warning', 'Category is required.');
      return;
    }
    setSavingService(true);
    try {
      await saveAdminSubscriptionService({
        id: editingService?.id,
        category_id: svcCategoryId,
        name: svcName.trim(),
        slug: svcSlug.trim() || slugifyServiceName(svcName),
        description: svcDescription.trim(),
        logo_url: svcLogoUrl.trim() || null,
        terms_and_conditions: svcTerms.trim(),
        availability_status: svcAvailability,
        is_featured: svcFeatured,
        is_active: svcActive,
        display_order: Number(svcOrder) || 0,
      });
      showToast('success', editingService ? 'Service updated.' : 'Service created.');
      setServiceModalOpen(false);
      await loadCatalog();
    } catch (err: unknown) {
      showToast('error', (err as Error)?.message || 'Failed to save service.');
    } finally {
      setSavingService(false);
    }
  };

  const handleDeleteService = async (svc: SubscriptionService) => {
    if (!confirm(`Delete "${svc.name}" and all of its subscription plans?`)) return;
    try {
      await removeAdminSubscriptionService(svc.id);
      showToast('success', `"${svc.name}" deleted.`);
      await loadCatalog();
    } catch (err: unknown) {
      showToast('error', (err as Error)?.message || 'Failed to delete service.');
    }
  };

  const openCreatePlan = (svc: SubscriptionService) => {
    setPlanService(svc);
    setEditingPlan(null);
    setPlanName('');
    setPlanDuration('1 Month');
    setPlanDurationDays('30');
    setPlanRefPrice('');
    setPlanOtherPrice('');
    setPlanSellPrice('');
    setPlanCurrency('INR');
    setPlanAvailability('available');
    setPlanActive(true);
    setPlanFeaturesText('');
    setPlanOrder(String((svc.plans?.length || 0) + 1));
    setPlanModalOpen(true);
  };

  const openEditPlan = (svc: SubscriptionService, plan: SubscriptionPlan) => {
    setPlanService(svc);
    setEditingPlan(plan);
    setPlanName(plan.name);
    setPlanDuration(plan.duration_label);
    setPlanDurationDays(plan.duration_days ? String(plan.duration_days) : '');
    setPlanRefPrice(String(plan.reference_price));
    setPlanOtherPrice(
      plan.other_platform_price !== null && plan.other_platform_price !== undefined
        ? String(plan.other_platform_price)
        : ''
    );
    setPlanSellPrice(String(plan.selling_price));
    setPlanCurrency(plan.currency || 'INR');
    setPlanAvailability(plan.availability_status);
    setPlanActive(plan.is_active);
    setPlanFeaturesText((plan.features || []).join('\n'));
    setPlanOrder(String(plan.display_order ?? 0));
    setPlanModalOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planService) return;
    const refPrice = Number(planRefPrice);
    const sellPrice = Number(planSellPrice);
    const otherPrice = planOtherPrice.trim() ? Number(planOtherPrice) : null;

    if (!planName.trim() || !planDuration.trim()) {
      showToast('warning', 'Plan name and duration are required.');
      return;
    }
    if (!Number.isFinite(refPrice) || refPrice < 0 || !Number.isFinite(sellPrice) || sellPrice < 0) {
      showToast('warning', 'Prices must be valid non-negative numbers.');
      return;
    }
    if (otherPrice !== null && (!Number.isFinite(otherPrice) || otherPrice < 0)) {
      showToast('warning', 'Other platform price must be a non-negative number.');
      return;
    }

    setSavingPlan(true);
    try {
      const features = planFeaturesText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      await saveAdminSubscriptionPlan({
        id: editingPlan?.id,
        service_id: planService.id,
        name: planName.trim(),
        duration_label: planDuration.trim(),
        duration_days: planDurationDays.trim() ? Number(planDurationDays) : null,
        reference_price: refPrice,
        other_platform_price: otherPrice,
        selling_price: sellPrice,
        currency: planCurrency,
        availability_status: planAvailability,
        is_active: planActive,
        features,
        display_order: Number(planOrder) || 0,
      });

      showToast('success', editingPlan ? 'Plan updated.' : 'Plan added.');
      setPlanModalOpen(false);
      await loadCatalog();
    } catch (err: unknown) {
      showToast('error', (err as Error)?.message || 'Failed to save plan.');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleDeletePlan = async (plan: SubscriptionPlan) => {
    if (!confirm(`Delete plan "${plan.name}"?`)) return;
    try {
      await removeAdminSubscriptionPlan(plan.id);
      showToast('success', 'Plan deleted.');
      await loadCatalog();
    } catch (err: unknown) {
      showToast('error', (err as Error)?.message || 'Failed to delete plan.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const parsedRetention = retentionInput.trim() ? Number(retentionInput.trim()) : null;
      const saved = await saveAdminSubscriptionContactSettings({
        ...contactSettings,
        chat_retention_days: parsedRetention,
      });
      setContactSettings(saved);
      showToast('success', 'Contact links and chat retention settings saved.');
    } catch (err: unknown) {
      showToast('error', (err as Error)?.message || 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Digital Subscriptions Manager
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Manage authorized subscription services, dynamic plans, automatic discounts, logos, and
            official contact links.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadCatalog}
            className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {activeTab === 'catalog' && (
            <button
              type="button"
              onClick={openCreateService}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:brightness-110 text-xs font-bold text-white shadow-md shadow-amber-600/20 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Service</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'catalog'
              ? 'bg-gradient-to-r from-amber-600 to-orange-600 text-white'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Services & Plans ({services.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'settings'
              ? 'bg-gradient-to-r from-amber-600 to-orange-600 text-white'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Contact Links & Chat Retention</span>
        </button>
      </div>

      {activeTab === 'catalog' ? (
        <div className="space-y-5">
          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search services..."
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs sm:text-sm text-white focus:outline-none"
            >
              <option value="All">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
              <span>Loading subscription catalog...</span>
            </div>
          ) : filteredServices.length === 0 ? (
            <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-10 text-center space-y-2">
              <p className="text-sm font-bold text-white">No services found</p>
              <p className="text-xs text-slate-400">
                Add a new subscription service or adjust your search/category filter.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredServices.map((svc) => {
                const availMeta = getAvailabilityMeta(svc.availability_status);
                const plans = svc.plans || [];

                return (
                  <div
                    key={svc.id}
                    className="rounded-2xl bg-slate-900/75 border border-slate-800 p-5 space-y-4"
                  >
                    {/* Service Top Row */}
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="flex items-start gap-3.5">
                        {svc.logo_url ? (
                          <img
                            src={svc.logo_url}
                            alt={svc.name}
                            className="w-12 h-12 rounded-xl object-cover bg-slate-950 border border-slate-800 flex-shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center font-extrabold text-amber-300 flex-shrink-0">
                            {svc.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}

                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-bold text-white">{svc.name}</h3>
                            {svc.category?.name && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                                {svc.category.name}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${availMeta.badgeClass}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${availMeta.dotClass}`} />
                              {availMeta.label}
                            </span>
                            {svc.is_featured && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                <Star className="w-2.5 h-2.5 fill-amber-300" />
                                Homepage Featured
                              </span>
                            )}
                            {!svc.is_active && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30">
                                Hidden
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-400 max-w-2xl">{svc.description}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => openCreatePlan(svc)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-xs font-bold text-cyan-300 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Plan</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditService(svc)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteService(svc)}
                          className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 cursor-pointer"
                          title="Delete service"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Plans Table */}
                    <div className="pt-3 border-t border-slate-800/80">
                      {plans.length === 0 ? (
                        <div className="text-xs text-slate-500 flex items-center justify-between bg-slate-950/50 rounded-xl px-4 py-3 border border-slate-800/60">
                          <span>No subscription plans configured yet for {svc.name}.</span>
                          <button
                            type="button"
                            onClick={() => openCreatePlan(svc)}
                            className="text-cyan-400 font-bold hover:underline cursor-pointer"
                          >
                            + Add First Plan
                          </button>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                          {plans.map((plan) => {
                            const disc = formatDiscountLabel(plan.discount_percent);
                            const pMeta = getAvailabilityMeta(plan.availability_status);
                            return (
                              <div
                                key={plan.id}
                                className="rounded-xl bg-slate-950/75 border border-slate-800 p-3.5 flex flex-col justify-between gap-3"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                                      <span>{plan.name}</span>
                                      {!plan.is_active && (
                                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300">
                                          Inactive
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-slate-400">
                                      Duration: {plan.duration_label}
                                    </div>
                                  </div>

                                  {disc && (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                      {disc}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-baseline justify-between gap-2 text-xs">
                                  <div>
                                    <span className="text-base font-extrabold text-cyan-300">
                                      {formatSubscriptionPrice(plan.selling_price, plan.currency)}
                                    </span>
                                    {plan.reference_price > 0 && (
                                      <span className="ml-2 text-[11px] text-slate-500 line-through">
                                        {formatSubscriptionPrice(
                                          plan.reference_price,
                                          plan.currency
                                        )}
                                      </span>
                                    )}
                                  </div>
                                  {plan.other_platform_price !== null &&
                                    plan.other_platform_price > 0 && (
                                      <span className="text-[10px] text-slate-400">
                                        Other:{' '}
                                        {formatSubscriptionPrice(
                                          plan.other_platform_price,
                                          plan.currency
                                        )}
                                      </span>
                                    )}
                                </div>

                                <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${pMeta.badgeClass}`}
                                  >
                                    {pMeta.label}
                                  </span>

                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openEditPlan(svc, plan)}
                                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                                      title="Edit plan"
                                    >
                                      <Edit2 className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeletePlan(plan)}
                                      className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                                      title="Delete plan"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Contact Links & Retention Settings Tab */
        <form
          onSubmit={handleSaveSettings}
          className="rounded-2xl bg-slate-900/75 border border-slate-800 p-6 space-y-6 max-w-3xl"
        >
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Official External Contact Links & Chat Retention</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Website Private Order Chat remains the primary channel. Optionally enable official
              WhatsApp, Telegram, or Instagram links for customer convenience.
            </p>
          </div>

          {/* WhatsApp */}
          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-xs font-bold text-emerald-300">Official WhatsApp</span>
              <input
                type="checkbox"
                checked={contactSettings.whatsapp_enabled}
                onChange={(e) =>
                  setContactSettings((p) => ({ ...p, whatsapp_enabled: e.target.checked }))
                }
                className="rounded bg-slate-900 border-slate-700 text-emerald-500"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                type="url"
                value={contactSettings.whatsapp_url}
                onChange={(e) =>
                  setContactSettings((p) => ({ ...p, whatsapp_url: e.target.value }))
                }
                placeholder="https://wa.me/919876543210"
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white focus:outline-none"
              />
              <input
                type="text"
                value={contactSettings.whatsapp_label}
                onChange={(e) =>
                  setContactSettings((p) => ({ ...p, whatsapp_label: e.target.value }))
                }
                placeholder="Button Label"
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white focus:outline-none"
              />
            </div>
          </div>

          {/* Telegram */}
          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-xs font-bold text-sky-300">Official Telegram</span>
              <input
                type="checkbox"
                checked={contactSettings.telegram_enabled}
                onChange={(e) =>
                  setContactSettings((p) => ({ ...p, telegram_enabled: e.target.checked }))
                }
                className="rounded bg-slate-900 border-slate-700 text-sky-500"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                type="url"
                value={contactSettings.telegram_url}
                onChange={(e) =>
                  setContactSettings((p) => ({ ...p, telegram_url: e.target.value }))
                }
                placeholder="https://t.me/yourhandle"
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white focus:outline-none"
              />
              <input
                type="text"
                value={contactSettings.telegram_label}
                onChange={(e) =>
                  setContactSettings((p) => ({ ...p, telegram_label: e.target.value }))
                }
                placeholder="Button Label"
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white focus:outline-none"
              />
            </div>
          </div>

          {/* Instagram */}
          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-xs font-bold text-pink-300">Official Instagram</span>
              <input
                type="checkbox"
                checked={contactSettings.instagram_enabled}
                onChange={(e) =>
                  setContactSettings((p) => ({ ...p, instagram_enabled: e.target.checked }))
                }
                className="rounded bg-slate-900 border-slate-700 text-pink-500"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                type="url"
                value={contactSettings.instagram_url}
                onChange={(e) =>
                  setContactSettings((p) => ({ ...p, instagram_url: e.target.value }))
                }
                placeholder="https://instagram.com/yourhandle"
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white focus:outline-none"
              />
              <input
                type="text"
                value={contactSettings.instagram_label}
                onChange={(e) =>
                  setContactSettings((p) => ({ ...p, instagram_label: e.target.value }))
                }
                placeholder="Button Label"
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white focus:outline-none"
              />
            </div>
          </div>

          {/* Retention & Notice */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                Chat History Retention (Days)
              </label>
              <input
                type="number"
                min={1}
                max={3650}
                value={retentionInput}
                onChange={(e) => setRetentionInput(e.target.value)}
                placeholder="Leave blank for permanent retention"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Leave empty to keep chat history permanently.
              </p>
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                Primary Channel Notice
              </label>
              <input
                type="text"
                value={contactSettings.primary_channel_notice}
                onChange={(e) =>
                  setContactSettings((p) => ({ ...p, primary_channel_notice: e.target.value }))
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-xs font-bold text-white cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{savingSettings ? 'Saving...' : 'Save Contact & Retention Settings'}</span>
          </button>
        </form>
      )}

      {/* Service Create / Edit Modal */}
      {serviceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden my-6">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
              <h3 className="text-base font-bold text-white">
                {editingService ? `Edit Service: ${editingService.name}` : 'Add Subscription Service'}
              </h3>
              <button
                type="button"
                onClick={() => setServiceModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveService} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Service Name *</label>
                  <input
                    type="text"
                    required
                    value={svcName}
                    onChange={(e) => {
                      setSvcName(e.target.value);
                      if (!editingService) setSvcSlug(slugifyServiceName(e.target.value));
                    }}
                    placeholder="e.g. Netflix, Spotify Premium"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Category *</label>
                  <select
                    required
                    value={svcCategoryId}
                    onChange={(e) => setSvcCategoryId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">URL Slug</label>
                  <input
                    type="text"
                    value={svcSlug}
                    onChange={(e) => setSvcSlug(e.target.value)}
                    placeholder="netflix"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Availability</label>
                  <select
                    value={svcAvailability}
                    onChange={(e) => setSvcAvailability(e.target.value as SubscriptionAvailability)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                  >
                    <option value="available">Available</option>
                    <option value="limited">Limited Slots</option>
                    <option value="out_of_stock">Out of Stock</option>
                    <option value="coming_soon">Coming Soon / Configuring</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Display Order</label>
                  <input
                    type="number"
                    value={svcOrder}
                    onChange={(e) => setSvcOrder(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Logo Upload or URL */}
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                <label className="block font-semibold text-slate-300">Service Logo / Image</label>
                <div className="flex flex-col sm:flex-row items-center gap-3">
                  {svcLogoUrl && (
                    <img
                      src={svcLogoUrl}
                      alt="Preview"
                      className="w-11 h-11 rounded-xl object-cover border border-slate-700"
                    />
                  )}
                  <input
                    type="url"
                    value={svcLogoUrl}
                    onChange={(e) => setSvcLogoUrl(e.target.value)}
                    placeholder="https://... or upload an image"
                    className="flex-1 w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white focus:outline-none"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={svcDescription}
                  onChange={(e) => setSvcDescription(e.target.value)}
                  placeholder="Describe the authorized subscription or gift code..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Terms & Conditions
                </label>
                <textarea
                  rows={3}
                  value={svcTerms}
                  onChange={(e) => setSvcTerms(e.target.value)}
                  placeholder="Activation instructions, region eligibility, and official channel terms..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={svcFeatured}
                    onChange={(e) => setSvcFeatured(e.target.checked)}
                    className="rounded bg-slate-950 border-slate-700 text-amber-500"
                  />
                  <span className="font-semibold text-amber-300">Feature on Homepage</span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={svcActive}
                    onChange={(e) => setSvcActive(e.target.checked)}
                    className="rounded bg-slate-950 border-slate-700 text-emerald-500"
                  />
                  <span className="font-semibold text-slate-200">Active (Visible in Catalog)</span>
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setServiceModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingService}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingService ? 'Saving...' : 'Save Service'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Plan Create / Edit Modal */}
      {planModalOpen && planService && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto">
          <div className="w-full max-w-xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden my-6">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
              <div>
                <div className="text-[11px] font-bold text-cyan-400 uppercase">
                  {planService.name}
                </div>
                <h3 className="text-base font-bold text-white">
                  {editingPlan ? `Edit Plan: ${editingPlan.name}` : 'Add Subscription Plan'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePlan} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Plan Name *</label>
                  <input
                    type="text"
                    required
                    value={planName}
                    onChange={(e) => setPlanName(e.target.value)}
                    placeholder="e.g. Individual Plan, Premium 4K"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Duration Label *</label>
                  <input
                    type="text"
                    required
                    value={planDuration}
                    onChange={(e) => setPlanDuration(e.target.value)}
                    placeholder="e.g. 1 Month, 6 Months, 1 Year"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Dynamic Prices + Automatic Discount Preview */}
              <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">
                      Reference / MRP Price *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={planRefPrice}
                      onChange={(e) => setPlanRefPrice(e.target.value)}
                      placeholder="649"
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">
                      Other Platform Price
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={planOtherPrice}
                      onChange={(e) => setPlanOtherPrice(e.target.value)}
                      placeholder="Optional"
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-cyan-300 mb-1">
                      Our Selling Price *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={planSellPrice}
                      onChange={(e) => setPlanSellPrice(e.target.value)}
                      placeholder="499"
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-cyan-500/40 text-white font-bold focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                  <span className="text-slate-400">
                    Auto-calculated Discount:{' '}
                    <span className="font-mono text-slate-300">
                      ((Ref - Our) / Ref) × 100
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-extrabold">
                    <Tag className="w-3 h-3" />
                    {liveDiscountPreview > 0 ? `${liveDiscountPreview}% OFF` : '0% (No negative offer)'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Currency</label>
                  <select
                    value={planCurrency}
                    onChange={(e) => setPlanCurrency(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Availability</label>
                  <select
                    value={planAvailability}
                    onChange={(e) => setPlanAvailability(e.target.value as PlanAvailability)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                  >
                    <option value="available">Available</option>
                    <option value="limited">Limited Slots</option>
                    <option value="out_of_stock">Out of Stock</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Duration (Days)</label>
                  <input
                    type="number"
                    min="1"
                    value={planDurationDays}
                    onChange={(e) => setPlanDurationDays(e.target.value)}
                    placeholder="30"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Plan Highlights (one per line)
                </label>
                <textarea
                  rows={3}
                  value={planFeaturesText}
                  onChange={(e) => setPlanFeaturesText(e.target.value)}
                  placeholder={'Official voucher code\nInstant private chat delivery\nWorks on personal account'}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                />
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={planActive}
                  onChange={(e) => setPlanActive(e.target.checked)}
                  className="rounded bg-slate-950 border-slate-700 text-emerald-500"
                />
                <span className="font-semibold text-slate-200">Plan Active</span>
              </label>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPlanModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 text-white font-bold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingPlan ? 'Saving...' : 'Save Plan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
