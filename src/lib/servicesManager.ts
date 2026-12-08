import { collection, query, where, getDocs, doc, writeBatch, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { supabase } from './supabase';
import { getApiBase } from './walletApi';
import {
  calculateServicePricing,
  calculateServicePricingFromINR,
  getPricingConfig,
  savePricingConfig,
  DEFAULT_USD_INR_RATE,
  ceilTo2Decimals,
  MARKUP_PERCENT,
  SERVER2_MARKUP_PERCENT,
  SERVER2_MARKUP_MULTIPLIER,
  SERVER3_MARKUP_PERCENT,
  SERVER3_MARKUP_MULTIPLIER,
} from './pricing';
import type { ServiceDoc } from '../types/dashboard';
import type { NotPanelSyncDiagnostics } from '../types/admin';

/**
 * Compact tuple stored in Supabase admin_settings ('notpanel_service_meta'):
 * [rateUSD, subCategory, platformSlug, refill (0|1), cancel (0|1), dripfeed (0|1), avgMinutes]
 */
type ServiceMetaTuple = [number, string, string, number, number, number, number];

/**
 * Verified fallback core catalog (used ONLY if both Supabase and Firestore are completely unreachable)
 */
export const RAW_NOTPANEL_CORE_SERVICES = [
  {
    id: 'notpanel-2828',
    externalServiceId: '2828',
    name: 'Telegram Post Views — Public Channels',
    category: 'Telegram',
    description: 'Instant high-speed post views for public Telegram channels. Real algorithmic delivery.',
    rateUSD: 0.06,
    minQuantity: 10,
    maxQuantity: 100000,
  },
  {
    id: 'notpanel-2817',
    externalServiceId: '2817',
    name: 'Telegram Post Views — Best⚡️',
    category: 'Telegram',
    description: 'Ultra-fast delivery Telegram views with instant server activation for latest messages.',
    rateUSD: 0.04,
    minQuantity: 10,
    maxQuantity: 10000,
  },
  {
    id: 'notpanel-2829',
    externalServiceId: '2829',
    name: 'Telegram Custom Emoji Reactions — Best⚡️',
    category: 'Telegram',
    description: 'Positive multi-emoji reactions (👍, ❤️, 🔥, 🎉) to boost channel engagement.',
    rateUSD: 0.10,
    minQuantity: 10,
    maxQuantity: 10000,
  },
  {
    id: 'notpanel-31890',
    externalServiceId: '31890',
    name: 'Instagram Reel Views — Instant Start',
    category: 'Instagram',
    description: 'Instant start reel impressions and video views to trigger the Instagram Explore feed.',
    rateUSD: 0.12,
    minQuantity: 100,
    maxQuantity: 100000000,
  },
  {
    id: 'notpanel-21254',
    externalServiceId: '21254',
    name: 'Instagram Likes — HQ Worldwide',
    category: 'Instagram',
    description: 'High-quality permanent post and reel likes from active worldwide profiles.',
    rateUSD: 0.90,
    minQuantity: 10,
    maxQuantity: 500000,
  },
  {
    id: 'notpanel-31918',
    externalServiceId: '31918',
    name: 'Instagram Shares — Instant Fast',
    category: 'Instagram',
    description: 'Superfast Instagram post and reel shares to boost organic ranking.',
    rateUSD: 0.006,
    minQuantity: 100,
    maxQuantity: 1000000,
  },
  {
    id: 'notpanel-42380',
    externalServiceId: '42380',
    name: 'YouTube Shorts Likes — Very Fast',
    category: 'YouTube',
    description: 'Instant likes for YouTube Shorts with high retention to rank in the Shorts feed.',
    rateUSD: 1.43,
    minQuantity: 20,
    maxQuantity: 5000,
  },
  {
    id: 'notpanel-42547',
    externalServiceId: '42547',
    name: 'YouTube Subscribers — Rapid Growth',
    category: 'YouTube',
    description: 'Steady, non-drop channel subscribers to reach YouTube partner monetization milestones.',
    rateUSD: 0.13,
    minQuantity: 100,
    maxQuantity: 100000,
  },
  {
    id: 'notpanel-37341',
    externalServiceId: '37341',
    name: 'YouTube Likes — Economy · HQ · Non Drop',
    category: 'YouTube',
    description: 'High-quality organic video likes with natural distribution and permanent retention.',
    rateUSD: 1.37,
    minQuantity: 10,
    maxQuantity: 100000,
  },
  {
    id: 'notpanel-37576',
    externalServiceId: '37576',
    name: 'Facebook Reel Views — HQ · Economy',
    category: 'Facebook',
    description: 'High-speed views for public Facebook reels and videos with instant start.',
    rateUSD: 0.06,
    minQuantity: 100,
    maxQuantity: 50000000,
  },
  {
    id: 'notpanel-32118',
    externalServiceId: '32118',
    name: 'Facebook Post Likes — Worldwide',
    category: 'Facebook',
    description: 'Worldwide profile post and photo likes with natural speed and high retention.',
    rateUSD: 0.31,
    minQuantity: 10,
    maxQuantity: 100000,
  },
  {
    id: 'notpanel-36886',
    externalServiceId: '36886',
    name: 'TikTok Video Views — Non Drop',
    category: 'TikTok',
    description: 'Non-drop TikTok views to boost FYP (For You Page) algorithmic discovery.',
    rateUSD: 0.15,
    minQuantity: 100,
    maxQuantity: 50000,
  },
  {
    id: 'notpanel-36879',
    externalServiceId: '36879',
    name: 'TikTok Video Views — HQ Fast',
    category: 'TikTok',
    description: 'Ultra-high-speed instant TikTok video views for high-volume viral campaigns.',
    rateUSD: 0.02,
    minQuantity: 100,
    maxQuantity: 100000000,
  },
];

export function buildCoreServicesList(exchangeRate = DEFAULT_USD_INR_RATE): ServiceDoc[] {
  return RAW_NOTPANEL_CORE_SERVICES.map((raw) => {
    const pricing = calculateServicePricing(raw.rateUSD, exchangeRate);
    return {
      id: raw.id,
      name: raw.name,
      category: raw.category,
      description: raw.description,
      minQuantity: raw.minQuantity,
      maxQuantity: raw.maxQuantity,
      approved: true,
      active: true,
      providerId: 'prov_notpanel_v3',
      externalServiceId: raw.externalServiceId,
      providerRateUSD: raw.rateUSD,
      providerCost: pricing.providerCostPer1000INR,
      pricePer1000: pricing.sellingPricePer1000INR,
      markupPercent: MARKUP_PERCENT,
      lastRateSyncAt: new Date().toISOString(),
    };
  });
}

export const NOTPANEL_CORE_SERVICES: ServiceDoc[] = buildCoreServicesList(DEFAULT_USD_INR_RATE);

export const NOTPANEL_CORE_MAP = new Map(
  RAW_NOTPANEL_CORE_SERVICES.map((s) => [s.externalServiceId, s])
);

const SERVICES_CACHE_TTL_MS = 5 * 60 * 1000;
const SERVICES_FETCH_TIMEOUT_MS = 15000;
const SUPABASE_PAGE_SIZE = 1000;
export const FEATURED_SERVICES_SETTING_KEY = 'featured_service_ids';

let cachedApprovedServices: ServiceDoc[] | null = null;
let cachedAllServices: ServiceDoc[] | null = null;
let cachedMetaMap: Record<string, ServiceMetaTuple> | null = null;
let cachedPrimeSmmMetaMap: Record<string, ServiceMetaTuple> | null = null;
let cachedSmmVaultMetaMap: Record<string, ServiceMetaTuple> | null = null;
let cachedFeaturedIds: string[] | null = null;
let lastFeaturedFetchTime = 0;
let lastServicesFetchTime = 0;
let inFlightServicesPromise: Promise<ServiceDoc[]> | null = null;

export async function fetchFeaturedServiceIds(forceRefresh = false): Promise<string[]> {
  if (
    !forceRefresh &&
    cachedFeaturedIds !== null &&
    Date.now() - lastFeaturedFetchTime < SERVICES_CACHE_TTL_MS
  ) {
    return cachedFeaturedIds;
  }

  try {
    const { data, error } = await withTimeout(
      Promise.resolve(
        supabase
          .from('admin_settings')
          .select('value')
          .eq('key', FEATURED_SERVICES_SETTING_KEY)
          .maybeSingle()
      ),
      3500
    );

    if (!error && data?.value) {
      const val = data.value as { ids?: unknown } | unknown[];
      const rawIds = Array.isArray(val)
        ? val
        : Array.isArray((val as { ids?: unknown })?.ids)
        ? ((val as { ids: unknown[] }).ids)
        : [];
      const clean = Array.from(new Set(rawIds.map((id) => String(id).trim()).filter(Boolean)));
      cachedFeaturedIds = clean;
      lastFeaturedFetchTime = Date.now();
      return clean;
    }
  } catch {
    // non-fatal
  }

  return cachedFeaturedIds || [];
}

export async function setServiceFeatured(
  serviceId: string,
  featured: boolean
): Promise<string[]> {
  const cleanId = String(serviceId || '').trim();
  if (!cleanId) return cachedFeaturedIds || [];

  const current = await fetchFeaturedServiceIds(true);
  const nextSet = new Set(current);
  if (featured) {
    nextSet.add(cleanId);
  } else {
    nextSet.delete(cleanId);
  }
  const nextIds = Array.from(nextSet);
  const nowIso = new Date().toISOString();

  const { error } = await supabase.from('admin_settings').upsert(
    {
      key: FEATURED_SERVICES_SETTING_KEY,
      value: { ids: nextIds, updatedAt: nowIso },
      updated_at: nowIso,
    },
    { onConflict: 'key' }
  );

  if (error) {
    throw new Error(error.message);
  }

  cachedFeaturedIds = nextIds;
  lastFeaturedFetchTime = Date.now();
  clearServicesCache();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('vault:featured-services-updated'));
  }
  return nextIds;
}

export function getCachedApprovedServices(): ServiceDoc[] | null {
  if (cachedApprovedServices && Date.now() - lastServicesFetchTime < SERVICES_CACHE_TTL_MS) {
    return cachedApprovedServices;
  }
  return null;
}

export function clearServicesCache(): void {
  cachedApprovedServices = null;
  cachedAllServices = null;
  lastServicesFetchTime = 0;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('Service fetch timeout')), ms)
    ),
  ]);
}

function extractExternalId(id: string, explicitExtId?: string): string {
  if (explicitExtId && explicitExtId.trim()) return explicitExtId.trim();
  if (id.startsWith('notpanel-')) return id.slice('notpanel-'.length);
  if (id.startsWith('primesmm-')) return id.slice('primesmm-'.length);
  if (id.startsWith('smmvault-')) return id.slice('smmvault-'.length);
  return '';
}

function parseQuantityValue(val: unknown, fallback: number): number {
  const num = Number(val);
  return Number.isFinite(num) && num >= 1 ? Math.floor(num) : fallback;
}

function normalizeServicePricing(
  raw: {
    id: string;
    name?: string;
    category?: string;
    description?: string;
    pricePer1000?: number;
    minQuantity?: number;
    maxQuantity?: number;
    approved?: boolean;
    active?: boolean;
    providerId?: string;
    providerCost?: number;
    providerRateUSD?: number;
    externalServiceId?: string;
  },
  exchangeRate: number,
  metaMap?: Record<string, ServiceMetaTuple> | null,
  primeSmmMetaMap?: Record<string, ServiceMetaTuple> | null,
  smmVaultMetaMap?: Record<string, ServiceMetaTuple> | null
): ServiceDoc {
  const isSmmVault =
    raw.id.startsWith('smmvault-') || raw.providerId === 'prov_smmvault_v2';
  const isPrimeSmm =
    !isSmmVault &&
    (raw.id.startsWith('primesmm-') || raw.providerId === 'prov_primesmm_v2');
  const isInrProvider = isSmmVault || isPrimeSmm;
  const extId = extractExternalId(raw.id, raw.externalServiceId);
  const meta = isSmmVault
    ? extId && smmVaultMetaMap
      ? smmVaultMetaMap[extId]
      : undefined
    : isPrimeSmm
    ? extId && primeSmmMetaMap
      ? primeSmmMetaMap[extId]
      : undefined
    : extId && metaMap
    ? metaMap[extId]
    : undefined;
  const coreItem = !isInrProvider && extId ? NOTPANEL_CORE_MAP.get(extId) : null;

  let providerCost = Number(raw.providerCost || 0);
  let sellingPrice = Number(raw.pricePer1000 || 0);
  let rateUSD = 0;

  if (isInrProvider) {
    const activeMarkupPercent = isSmmVault
      ? SERVER3_MARKUP_PERCENT
      : SERVER2_MARKUP_PERCENT;
    const activeMultiplier = isSmmVault
      ? SERVER3_MARKUP_MULTIPLIER
      : SERVER2_MARKUP_MULTIPLIER;
    const rateINR = Number(meta ? meta[0] : 0);
    if (rateINR > 0) {
      const pricing = calculateServicePricingFromINR(rateINR, activeMarkupPercent);
      providerCost = pricing.providerCostPer1000INR;
      sellingPrice = pricing.sellingPricePer1000INR;
    } else if (providerCost > 0) {
      sellingPrice = ceilTo2Decimals(providerCost * activeMultiplier);
    } else if (sellingPrice > 0) {
      providerCost = Math.round((sellingPrice / activeMultiplier) * 100) / 100;
    }
  } else {
    rateUSD = Number(
      raw.providerRateUSD || (meta ? meta[0] : 0) || coreItem?.rateUSD || 0
    );

    if (rateUSD > 0) {
      const pricing = calculateServicePricing(rateUSD, exchangeRate);
      providerCost = pricing.providerCostPer1000INR;
      sellingPrice = pricing.sellingPricePer1000INR;
    } else if (providerCost > 0) {
      sellingPrice = ceilTo2Decimals(providerCost * 1.25);
    } else if (sellingPrice > 0) {
      providerCost = Math.round((sellingPrice / 1.25) * 100) / 100;
    }
  }

  return {
    id: raw.id,
    name: raw.name || 'Service',
    category: raw.category || 'General',
    subCategory: meta?.[1] || undefined,
    platformSlug: meta?.[2] || undefined,
    description: raw.description || '',
    pricePer1000: sellingPrice,
    minQuantity: parseQuantityValue(raw.minQuantity, 1),
    maxQuantity: parseQuantityValue(raw.maxQuantity, 100000),
    approved: raw.approved !== undefined ? Boolean(raw.approved) : true,
    active: raw.active !== undefined ? Boolean(raw.active) : true,
    providerId: isSmmVault
      ? 'prov_smmvault_v2'
      : isPrimeSmm
      ? 'prov_primesmm_v2'
      : raw.providerId || 'prov_notpanel_v3',
    providerCost,
    providerRateUSD: rateUSD > 0 ? rateUSD : undefined,
    providerCurrency: isInrProvider ? 'INR' : 'USD',
    externalServiceId: extId || undefined,
    markupPercent: isSmmVault
      ? SERVER3_MARKUP_PERCENT
      : isPrimeSmm
      ? SERVER2_MARKUP_PERCENT
      : MARKUP_PERCENT,
    refill: meta ? meta[3] === 1 : undefined,
    cancel: meta ? meta[4] === 1 : undefined,
    dripfeed: meta ? meta[5] === 1 : undefined,
    averageTimeMinutes: meta && meta[6] > 0 ? meta[6] : undefined,
  };
}

/**
 * Fetch ALL rows from Supabase `services` table via parallel paginated REST queries
 * so catalogs larger than PostgREST's 1,000-row limit (e.g. 8,410+ services) load completely.
 */
async function fetchAllSupabaseServices(onlyApprovedAndActive: boolean): Promise<{
  rows: any[];
  metaMap: Record<string, ServiceMetaTuple> | null;
  primeSmmMetaMap: Record<string, ServiceMetaTuple> | null;
  smmVaultMetaMap: Record<string, ServiceMetaTuple> | null;
}> {
  const buildQuery = (from: number, to: number, withCount: boolean) => {
    let q = supabase
      .from('services')
      .select(
        'id,name,category,description,price_per_1000,min_quantity,max_quantity,approved,active,provider_id',
        withCount ? { count: 'exact' } : undefined
      )
      .order('id', { ascending: true })
      .range(from, to);

    if (onlyApprovedAndActive) {
      q = q.eq('approved', true).eq('active', true);
    }
    return q;
  };

  const metaPromise = withTimeout(
    Promise.resolve(
      supabase
        .from('admin_settings')
        .select('key,value')
        .in('key', ['notpanel_service_meta', 'primesmm_service_meta', 'smmvault_service_meta'])
    ).then(({ data }) => {
      const rows = (data || []) as Array<{
        key: string;
        value: Record<string, ServiceMetaTuple>;
      }>;
      return {
        notpanel:
          rows.find((r) => r.key === 'notpanel_service_meta')?.value || null,
        primesmm:
          rows.find((r) => r.key === 'primesmm_service_meta')?.value || null,
        smmvault:
          rows.find((r) => r.key === 'smmvault_service_meta')?.value || null,
      };
    }),
    3500
  ).catch(() => ({
    notpanel: cachedMetaMap,
    primesmm: cachedPrimeSmmMetaMap,
    smmvault: cachedSmmVaultMetaMap,
  }));

  const firstPagePromise = withTimeout(
    Promise.resolve(buildQuery(0, SUPABASE_PAGE_SIZE - 1, true)),
    SERVICES_FETCH_TIMEOUT_MS
  );

  const [metaBundle, firstRes] = await Promise.all([metaPromise, firstPagePromise]);
  if (metaBundle.notpanel) cachedMetaMap = metaBundle.notpanel;
  if (metaBundle.primesmm) cachedPrimeSmmMetaMap = metaBundle.primesmm;
  if (metaBundle.smmvault) cachedSmmVaultMetaMap = metaBundle.smmvault;

  if (firstRes.error || !Array.isArray(firstRes.data) || firstRes.data.length === 0) {
    throw new Error(firstRes.error?.message || 'No Supabase services found');
  }

  const allRows: any[] = [...firstRes.data];
  const totalCount = firstRes.count ?? firstRes.data.length;

  if (totalCount > SUPABASE_PAGE_SIZE) {
    const pageRanges: Array<{ from: number; to: number }> = [];
    for (let offset = SUPABASE_PAGE_SIZE; offset < totalCount; offset += SUPABASE_PAGE_SIZE) {
      pageRanges.push({
        from: offset,
        to: Math.min(totalCount - 1, offset + SUPABASE_PAGE_SIZE - 1),
      });
    }

    const fetchPageWithRetry = async (from: number, to: number): Promise<any[]> => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const { data, error } = await withTimeout(
            Promise.resolve(buildQuery(from, to, false)),
            SERVICES_FETCH_TIMEOUT_MS
          );
          if (!error && Array.isArray(data)) return data;
        } catch {
          // retry once
        }
      }
      return [];
    };

    // Fetch in batches of 6 concurrent pages so browser connection limits never stall tail pages
    const CONCURRENCY = 6;
    for (let i = 0; i < pageRanges.length; i += CONCURRENCY) {
      const batch = pageRanges.slice(i, i + CONCURRENCY);
      const pages = await Promise.all(
        batch.map((r) => fetchPageWithRetry(r.from, r.to))
      );
      for (const p of pages) {
        allRows.push(...p);
      }
    }
  }

  return {
    rows: allRows,
    metaMap: metaBundle.notpanel || cachedMetaMap,
    primeSmmMetaMap: metaBundle.primesmm || cachedPrimeSmmMetaMap,
    smmVaultMetaMap: metaBundle.smmvault || cachedSmmVaultMetaMap,
  };
}

/**
 * Fetch approved and active services across ALL platforms and categories.
 * Handles 8,400+ services via parallel pagination + in-memory cache.
 */
export async function fetchApprovedServices(options?: {
  forceRefresh?: boolean;
}): Promise<ServiceDoc[]> {
  const now = Date.now();
  if (
    !options?.forceRefresh &&
    cachedApprovedServices &&
    now - lastServicesFetchTime < SERVICES_CACHE_TTL_MS
  ) {
    return cachedApprovedServices;
  }

  if (!options?.forceRefresh && inFlightServicesPromise) {
    return inFlightServicesPromise;
  }

  inFlightServicesPromise = (async () => {
    try {
      const [config, featuredIds] = await Promise.all([
        getPricingConfig().catch(() => ({
          usdInrRate: DEFAULT_USD_INR_RATE,
          markupPercent: MARKUP_PERCENT,
        })),
        fetchFeaturedServiceIds(Boolean(options?.forceRefresh)),
      ]);
      const featuredSet = new Set(featuredIds);
      const exchangeRate = config.usdInrRate || DEFAULT_USD_INR_RATE;

      // Authoritative catalog lives in Supabase (synced from Server 1, Server 2 & Server 3 APIs).
      // Never race stale Firestore docs against Supabase via Promise.any.
      let result: ServiceDoc[] | null = null;
      try {
        const supabaseData = await fetchAllSupabaseServices(true);
        result = supabaseData.rows.map((d: any) =>
          normalizeServicePricing(
            {
              id: d.id,
              name: d.name,
              category: d.category,
              description: d.description,
              pricePer1000: Number(d.price_per_1000 ?? d.pricePer1000 ?? 0),
              minQuantity: parseQuantityValue(d.min_quantity ?? d.minQuantity, 1),
              maxQuantity: parseQuantityValue(d.max_quantity ?? d.maxQuantity, 100000),
              approved: d.approved,
              active: d.active,
              providerId: d.provider_id || d.providerId,
            },
            exchangeRate,
            supabaseData.metaMap,
            supabaseData.primeSmmMetaMap,
            supabaseData.smmVaultMetaMap
          )
        );
      } catch {
        // Fallback to Firestore ONLY if Supabase is completely unavailable
        const firestoreDocs = await withTimeout(
          getDocs(
            query(
              collection(db, 'services'),
              where('approved', '==', true),
              where('active', '==', true)
            )
          ).then((snap) => (snap.empty ? null : snap.docs)),
          3500
        ).catch(() => null);

        if (firestoreDocs) {
          result = firestoreDocs.map((d) => {
            const data = d.data() as Partial<ServiceDoc>;
            return normalizeServicePricing(
              {
                id: d.id,
                name: data.name,
                category: data.category,
                description: data.description,
                pricePer1000: data.pricePer1000,
                minQuantity: data.minQuantity,
                maxQuantity: data.maxQuantity,
                approved: data.approved,
                active: data.active,
                providerId: data.providerId,
                providerCost: data.providerCost,
                providerRateUSD: data.providerRateUSD,
                externalServiceId: data.externalServiceId,
              },
              exchangeRate,
              cachedMetaMap,
              cachedPrimeSmmMetaMap,
              cachedSmmVaultMetaMap
            );
          });
        }
      }

      if (!result || result.length === 0) {
        result = buildCoreServicesList(exchangeRate);
      }

      const taggedResult = result.map((svc) => ({
        ...svc,
        featured: featuredSet.has(svc.id),
      }));

      cachedApprovedServices = taggedResult;
      lastServicesFetchTime = Date.now();
      return taggedResult;
    } finally {
      inFlightServicesPromise = null;
    }
  })();

  return inFlightServicesPromise;
}

/**
 * Fetch ALL services (including inactive/pending) for Admin Management pages
 */
export async function fetchAllAdminServices(options?: {
  forceRefresh?: boolean;
}): Promise<ServiceDoc[]> {
  if (
    !options?.forceRefresh &&
    cachedAllServices &&
    Date.now() - lastServicesFetchTime < SERVICES_CACHE_TTL_MS
  ) {
    return cachedAllServices;
  }

  const [config, featuredIds] = await Promise.all([
    getPricingConfig().catch(() => ({
      usdInrRate: DEFAULT_USD_INR_RATE,
      markupPercent: MARKUP_PERCENT,
    })),
    fetchFeaturedServiceIds(Boolean(options?.forceRefresh)),
  ]);
  const featuredSet = new Set(featuredIds);
  const exchangeRate = config.usdInrRate || DEFAULT_USD_INR_RATE;

  try {
    const { rows, metaMap, primeSmmMetaMap, smmVaultMetaMap } = await fetchAllSupabaseServices(false);
    const list = rows.map((d: any) => {
      const normalized = normalizeServicePricing(
        {
          id: d.id,
          name: d.name,
          category: d.category,
          description: d.description,
          pricePer1000: Number(d.price_per_1000 ?? d.pricePer1000 ?? 0),
          minQuantity: parseQuantityValue(d.min_quantity ?? d.minQuantity, 1),
          maxQuantity: parseQuantityValue(d.max_quantity ?? d.maxQuantity, 100000),
          approved: d.approved,
          active: d.active,
          providerId: d.provider_id || d.providerId,
        },
        exchangeRate,
        metaMap,
        primeSmmMetaMap,
        smmVaultMetaMap
      );
      return {
        ...normalized,
        featured: featuredSet.has(normalized.id),
      };
    });
    cachedAllServices = list;
    return list;
  } catch {
    const approvedFallback = await fetchApprovedServices(options);
    cachedAllServices = approvedFallback;
    return approvedFallback;
  }
}

/**
 * Trigger server-side full multi-provider catalog sync (never exposes API keys to client).
 * Returns { serverSupported: false } if deployed on static-only hosting without a backend API.
 */
export async function triggerServerCatalogSync(
  idToken?: string,
  provider: 'all' | 'notpanel' | 'primesmm' | 'smmvault' = 'all'
): Promise<{
  serverSupported: boolean;
  success: boolean;
  message?: string;
  diagnostics?: NotPanelSyncDiagnostics;
}> {
  try {
    const baseUrl = getApiBase();
    const qs = provider !== 'all' ? `?provider=${encodeURIComponent(provider)}` : '';
    const res = await withTimeout(
      fetch(`${baseUrl}/api/catalog/sync${qs}`, {
        method: 'POST',
        headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
      }),
      35000
    );

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        serverSupported: false,
        success: false,
        message: 'Static hosting detected — server-side API route (/api/catalog/sync) is not active here.',
      };
    }

    const data = await res.json();
    if (!res.ok) {
      return {
        serverSupported: true,
        success: false,
        message: data.error || 'Server catalog sync failed.',
      };
    }

    clearServicesCache();
    return {
      serverSupported: true,
      success: true,
      message: data.message,
      diagnostics: data as NotPanelSyncDiagnostics,
    };
  } catch (err: any) {
    return {
      serverSupported: false,
      success: false,
      message: err?.message || 'Unable to reach server sync endpoint.',
    };
  }
}

/**
 * Recalculate selling prices across ALL synced services in Supabase when USD-INR rate changes.
 * Preserves existing descriptions, IDs, and manual services.
 */
export async function recalculateAllServicesInDatabase(
  newExchangeRate: number
): Promise<{ success: boolean; updatedCount: number; error?: string }> {
  try {
    await savePricingConfig({ usdInrRate: newExchangeRate });
    const allServices = await fetchAllAdminServices({ forceRefresh: true });
    const nowIso = new Date().toISOString();

    const rowsToUpdate: Array<Record<string, any>> = [];
    for (const s of allServices) {
      if (s.providerRateUSD && s.providerRateUSD > 0) {
        const pricing = calculateServicePricing(s.providerRateUSD, newExchangeRate);
        rowsToUpdate.push({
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

    const CHUNK_SIZE = 500;
    for (let i = 0; i < rowsToUpdate.length; i += CHUNK_SIZE) {
      const chunk = rowsToUpdate.slice(i, i + CHUNK_SIZE);
      const { error } = await supabase
        .from('services')
        .upsert(chunk, { onConflict: 'id' });
      if (error) {
        throw new Error(error.message);
      }
    }

    clearServicesCache();
    return { success: true, updatedCount: rowsToUpdate.length };
  } catch (err: any) {
    return {
      success: false,
      updatedCount: 0,
      error: err?.message || 'Recalculation failed',
    };
  }
}

/**
 * Fetch Admin Integration Diagnostics comparing NotPanel provider state vs DB vs Frontend
 */
export async function fetchAdminSyncDiagnostics(): Promise<NotPanelSyncDiagnostics> {
  const [diagRes, totalCountRes, displayedServices] = await Promise.all([
    withTimeout(
      Promise.resolve(
        supabase
          .from('admin_settings')
          .select('value')
          .eq('key', 'notpanel_sync_diagnostics')
          .maybeSingle()
      ),
      3500
    ).catch(() => ({ data: null, error: null })),
    withTimeout(
      Promise.resolve(
        supabase
          .from('services')
          .select('id', { count: 'exact', head: true })
      ),
      3500
    ).catch(() => ({ count: null, error: null })),
    fetchApprovedServices(),
  ]);

  const storedDiag = (diagRes?.data?.value || null) as Partial<NotPanelSyncDiagnostics> | null;
  const dbCount = totalCountRes?.count ?? displayedServices.length;

  const platformCounts: Record<string, number> = {};
  const subCategories = new Set<string>();
  const displayedIds = new Set<string>();

  for (const s of displayedServices) {
    displayedIds.add(s.id);
    platformCounts[s.category] = (platformCounts[s.category] || 0) + 1;
    if (s.subCategory) {
      subCategories.add(`${s.category}::${s.subCategory}`);
    }
  }

  const totalFromProvider = storedDiag?.totalFromProvider ?? displayedServices.length;
  const missingServicesCount =
    storedDiag?.missingServicesCount !== undefined
      ? storedDiag.missingServicesCount
      : Math.max(0, totalFromProvider - dbCount);

  return {
    totalFromProvider,
    totalSavedInDb: dbCount,
    totalDisplayedOnWebsite: displayedServices.length,
    totalPlatformsDetected: Object.keys(platformCounts).length,
    totalSubCategoriesDetected:
      subCategories.size || storedDiag?.totalSubCategoriesDetected || Object.keys(platformCounts).length,
    platformCounts,
    missingServicesCount,
    missingServiceIds: storedDiag?.missingServiceIds || [],
    missingCategories: storedDiag?.missingCategories || [],
    apiErrors: storedDiag?.apiErrors || [],
    syncStatus: storedDiag?.syncStatus || (dbCount > 0 ? 'healthy' : 'never_synced'),
    lastSyncedAt: storedDiag?.lastSyncedAt || null,
    exchangeRateUsed: storedDiag?.exchangeRateUsed,
  };
}

/**
 * Publish & Seed fallback Core Services (preserved for backwards compatibility)
 */
export async function publishNotPanelServicesToDatabase(): Promise<{
  success: boolean;
  count: number;
  error?: string;
}> {
  try {
    // First attempt full server-side sync if backend API is available
    const serverSync = await triggerServerCatalogSync();
    if (serverSync.serverSupported && serverSync.success) {
      return {
        success: true,
        count: serverSync.diagnostics?.totalSavedInDb || 0,
      };
    }

    const config = await getPricingConfig().catch(() => ({
      usdInrRate: DEFAULT_USD_INR_RATE,
      markupPercent: MARKUP_PERCENT,
    }));
    const exchangeRate = config.usdInrRate || DEFAULT_USD_INR_RATE;
    const servicesToPublish = buildCoreServicesList(exchangeRate);
    const nowIso = new Date().toISOString();

    const batch = writeBatch(db);
    for (const s of servicesToPublish) {
      batch.set(
        doc(db, 'services', s.id),
        {
          ...s,
          updatedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
    const firestoreBatchSave = withTimeout(batch.commit(), 4000);

    const supabaseBulkSave = withTimeout(
      Promise.resolve(
        supabase.from('services').upsert(
          servicesToPublish.map((s) => ({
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
            created_at: nowIso,
          })),
          { onConflict: 'id' }
        )
      ).then(({ error }) => {
        if (error) throw new Error(error.message);
      }),
      4000
    );

    await Promise.any([firestoreBatchSave, supabaseBulkSave]);

    clearServicesCache();
    return { success: true, count: servicesToPublish.length };
  } catch (err: any) {
    const detail = err?.errors?.[0]?.message || err?.message || 'Publishing failed';
    return { success: false, count: 0, error: detail };
  }
}
